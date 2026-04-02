import * as vscode from 'vscode';
import * as https from 'https';
import * as http from 'http';

export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
}

export class OpenClawClient {
    private context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    getServerUrl(): string {
        const config = vscode.workspace.getConfiguration('openclaw');
        return config.get<string>('serverUrl') || '';
    }

    private getAuthToken(): string {
        const config = vscode.workspace.getConfiguration('openclaw');
        return config.get<string>('authToken') || '';
    }

    private getModel(): string {
        const config = vscode.workspace.getConfiguration('openclaw');
        return config.get<string>('model') || 'deepseek-chat';
    }

    async checkHealth(): Promise<{ status: string }> {
        const url = this.getServerUrl();
        if (!url) throw new Error('URL do servidor não configurada');
        const resp = await this.httpGet(`${url}/health`);
        return JSON.parse(resp);
    }

    /**
     * Stream chat messages from OpenClaw server (SSE)
     */
    async *streamChat(
        messages: ChatMessage[],
        systemPromptAddon?: string
    ): AsyncGenerator<string, void, unknown> {
        const url = this.getServerUrl();
        const token = this.getAuthToken();
        const model = this.getModel();

        if (!url) throw new Error('URL do servidor não configurada. Use "OpenClaw: Configurar Conexão"');
        if (!token) throw new Error('Token não configurado. Use "OpenClaw: Configurar Conexão"');

        const finalMessages = [...messages];

        // Inject enhanced system prompt for cybersecurity/coding expertise
        if (systemPromptAddon) {
            const existingSystem = finalMessages.find(m => m.role === 'system');
            if (existingSystem) {
                existingSystem.content += '\n\n' + systemPromptAddon;
            } else {
                finalMessages.unshift({ role: 'system', content: systemPromptAddon });
            }
        }

        const body = JSON.stringify({
            messages: finalMessages,
            model
        });

        const parsedUrl = new URL(`${url}/chat`);
        const isHttps = parsedUrl.protocol === 'https:';
        const reqModule = isHttps ? https : http;

        const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
            const req = reqModule.request(
                {
                    hostname: parsedUrl.hostname,
                    port: parsedUrl.port || (isHttps ? 443 : 80),
                    path: parsedUrl.pathname,
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`,
                        'Accept': 'text/event-stream'
                    },
                    timeout: 300000 // 5 min timeout for long operations
                },
                (res) => resolve(res)
            );
            req.on('error', reject);
            req.write(body);
            req.end();
        });

        if (response.statusCode !== 200) {
            let errorBody = '';
            for await (const chunk of response) {
                errorBody += chunk.toString();
            }
            throw new Error(`Servidor retornou ${response.statusCode}: ${errorBody}`);
        }

        // Parse SSE stream
        let buffer = '';
        for await (const chunk of response) {
            buffer += chunk.toString();
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const data = line.slice(6).trim();
                    if (data === '[DONE]') return;

                    try {
                        const parsed = JSON.parse(data);
                        const content = parsed?.choices?.[0]?.delta?.content;
                        if (content) {
                            yield content;
                        }
                    } catch {
                        // Some lines might be status messages
                        if (data.includes('⏳') || data.includes('✅') || data.includes('❌')) {
                            yield `\n${data}\n`;
                        }
                    }
                }
            }
        }
    }

    /**
     * Execute command on Oracle server
     */
    async execRemote(command: string, target: 'oracle' | 'local' | 'mac' = 'oracle'): Promise<string> {
        const url = this.getServerUrl();
        const token = this.getAuthToken();

        const toolName = target === 'oracle' ? 'exec' : target === 'local' ? 'local_exec' : 'mac_exec';

        const body = JSON.stringify({
            messages: [
                { role: 'system', content: 'Execute exatamente o comando solicitado e retorne o resultado.' },
                { role: 'user', content: `Execute: ${command}` }
            ],
            model: this.getModel()
        });

        const resp = await this.httpPost(`${url}/chat`, body, token);
        return resp;
    }

    /**
     * Query Supabase SQL via the OpenClaw server
     */
    async querySql(sql: string): Promise<string> {
        const url = this.getServerUrl();
        const token = this.getAuthToken();

        const body = JSON.stringify({
            messages: [
                {
                    role: 'system',
                    content: 'Execute a query SQL solicitada usando a ferramenta supabase_sql e retorne o resultado formatado.'
                },
                { role: 'user', content: `Execute esta SQL no Supabase: ${sql}` }
            ],
            model: this.getModel()
        });

        return this.httpPost(`${url}/chat`, body, token);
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
            const req = reqModule.request(
                {
                    hostname: parsedUrl.hostname,
                    port: parsedUrl.port || (isHttps ? 443 : 80),
                    path: parsedUrl.pathname,
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    timeout: 120000
                },
                (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => resolve(data));
                }
            );
            req.on('error', reject);
            req.write(body);
            req.end();
        });
    }
}
