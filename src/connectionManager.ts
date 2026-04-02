import * as vscode from 'vscode';
import * as https from 'https';
import * as http from 'http';

/**
 * Advanced connection manager for OpenClaw agent.
 * Handles:
 * - Auto-resolve tunnel URL from Supabase
 * - Connection health monitoring
 * - Automatic reconnection
 * - Direct command execution on Oracle/Zorin/Mac
 */
export class ConnectionManager {
    private context: vscode.ExtensionContext;
    private cachedTunnelUrl: string | null = null;
    private lastUrlResolve: number = 0;
    private readonly URL_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
    private healthCheckInterval?: NodeJS.Timeout;
    private isConnected = false;

    // Connection stats
    private stats = {
        totalRequests: 0,
        failedRequests: 0,
        lastLatency: 0,
        uptime: 0,
        reconnects: 0
    };

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    /**
     * Get the active server URL, auto-resolving from Supabase if needed
     */
    async getActiveUrl(): Promise<string> {
        const config = vscode.workspace.getConfiguration('openclaw');
        const manualUrl = config.get<string>('serverUrl');

        // If manual URL is set and not stale, use it
        if (manualUrl && !config.get<boolean>('autoResolveUrl')) {
            return manualUrl;
        }

        // Try to resolve from Supabase if cache is expired
        const now = Date.now();
        if (!this.cachedTunnelUrl || (now - this.lastUrlResolve) > this.URL_CACHE_TTL) {
            try {
                const resolved = await this.resolveFromSupabase();
                if (resolved) {
                    this.cachedTunnelUrl = resolved;
                    this.lastUrlResolve = now;
                    // Also update VS Code settings
                    if (resolved !== manualUrl) {
                        await config.update('serverUrl', resolved, vscode.ConfigurationTarget.Global);
                    }
                }
            } catch (e) {
                console.error('Failed to resolve tunnel URL:', e);
            }
        }

        return this.cachedTunnelUrl || manualUrl || '';
    }

    /**
     * Resolve tunnel URL from Supabase tunnel_status table
     */
    private async resolveFromSupabase(): Promise<string | null> {
        const config = vscode.workspace.getConfiguration('openclaw');
        const supabaseUrl = config.get<string>('supabaseUrl');
        const supabaseKey = config.get<string>('supabaseKey');

        if (!supabaseUrl || !supabaseKey) return null;

        return new Promise((resolve) => {
            const url = new URL(`${supabaseUrl}/rest/v1/tunnel_status?select=url&order=updated_at.desc&limit=1`);
            https.get(url.href, {
                headers: {
                    'apikey': supabaseKey,
                    'Authorization': `Bearer ${supabaseKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const rows = JSON.parse(data);
                        resolve(rows?.[0]?.url || null);
                    } catch {
                        resolve(null);
                    }
                });
            }).on('error', () => resolve(null));
        });
    }

    /**
     * Check server health with latency measurement
     */
    async checkHealth(): Promise<{ status: string; latency: number; serverInfo?: any }> {
        const url = await this.getActiveUrl();
        if (!url) throw new Error('Nenhuma URL de servidor configurada');

        const start = Date.now();
        const response = await this.httpGet(`${url}/health`);
        const latency = Date.now() - start;

        this.stats.lastLatency = latency;
        this.stats.totalRequests++;
        this.isConnected = true;

        const parsed = JSON.parse(response);
        return { ...parsed, latency };
    }

    /**
     * Execute command on a specific target machine
     */
    async execOnTarget(
        command: string,
        target: 'oracle' | 'zorin' | 'mac' = 'oracle'
    ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
        const url = await this.getActiveUrl();
        const token = this.getAuthToken();

        let endpoint: string;
        switch (target) {
            case 'oracle':
                endpoint = '/exec';
                break;
            case 'zorin':
                endpoint = '/zorin/exec';
                break;
            case 'mac':
                endpoint = '/zorin/mac_exec';
                break;
        }

        const body = JSON.stringify({ command });
        const response = await this.httpPost(`${url}${endpoint}`, body, token);
        this.stats.totalRequests++;

        try {
            return JSON.parse(response);
        } catch {
            return { stdout: response, stderr: '', exitCode: 0 };
        }
    }

    /**
     * Read a file from a remote machine
     */
    async readRemoteFile(
        filePath: string,
        target: 'oracle' | 'zorin' = 'oracle'
    ): Promise<string> {
        const url = await this.getActiveUrl();
        const token = this.getAuthToken();

        const endpoint = target === 'oracle' ? '/read_file' : '/zorin/read_file';
        const body = JSON.stringify({ path: filePath });
        return this.httpPost(`${url}${endpoint}`, body, token);
    }

    /**
     * Write a file to a remote machine
     */
    async writeRemoteFile(
        filePath: string,
        content: string,
        target: 'oracle' | 'zorin' = 'oracle'
    ): Promise<string> {
        const url = await this.getActiveUrl();
        const token = this.getAuthToken();

        const endpoint = target === 'oracle' ? '/write_file' : '/zorin/write_file';
        const body = JSON.stringify({ path: filePath, content });
        return this.httpPost(`${url}${endpoint}`, body, token);
    }

    /**
     * List directory on remote machine
     */
    async listRemoteDir(
        dirPath: string,
        target: 'oracle' | 'zorin' = 'oracle'
    ): Promise<string[]> {
        const url = await this.getActiveUrl();
        const token = this.getAuthToken();

        const endpoint = target === 'oracle' ? '/list_dir' : '/zorin/list_dir';
        const body = JSON.stringify({ path: dirPath });
        const response = await this.httpPost(`${url}${endpoint}`, body, token);

        try {
            return JSON.parse(response);
        } catch {
            return response.split('\n').filter(Boolean);
        }
    }

    /**
     * Get connection statistics
     */
    getStats() {
        return { ...this.stats, isConnected: this.isConnected };
    }

    /**
     * Start periodic health monitoring
     */
    startMonitoring(intervalMs: number = 60000) {
        this.stopMonitoring();
        this.healthCheckInterval = setInterval(async () => {
            try {
                await this.checkHealth();
            } catch {
                this.isConnected = false;
                this.stats.failedRequests++;

                // Try to re-resolve URL on failure
                this.cachedTunnelUrl = null;
                this.lastUrlResolve = 0;
            }
        }, intervalMs);
    }

    /**
     * Stop health monitoring
     */
    stopMonitoring() {
        if (this.healthCheckInterval) {
            clearInterval(this.healthCheckInterval);
            this.healthCheckInterval = undefined;
        }
    }

    /**
     * Force re-resolve tunnel URL
     */
    async forceResolve(): Promise<string | null> {
        this.cachedTunnelUrl = null;
        this.lastUrlResolve = 0;
        const url = await this.getActiveUrl();
        return url || null;
    }

    private getAuthToken(): string {
        return vscode.workspace.getConfiguration('openclaw').get<string>('authToken') || '';
    }

    private httpGet(url: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const parsedUrl = new URL(url);
            const reqModule = parsedUrl.protocol === 'https:' ? https : http;
            reqModule.get(parsedUrl.href, { timeout: 15000 }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
            }).on('error', reject);
        });
    }

    private httpPost(url: string, body: string, token: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const parsedUrl = new URL(url);
            const isHttps = parsedUrl.protocol === 'https:';
            const reqModule = isHttps ? https : http;
            const req = reqModule.request({
                hostname: parsedUrl.hostname,
                port: parsedUrl.port || (isHttps ? 443 : 80),
                path: parsedUrl.pathname,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                    'Content-Length': Buffer.byteLength(body)
                },
                timeout: 120000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
            });
            req.on('error', reject);
            req.write(body);
            req.end();
        });
    }
}
