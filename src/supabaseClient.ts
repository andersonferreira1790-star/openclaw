import * as vscode from 'vscode';
import * as https from 'https';

interface SupabaseQueryResult {
    data: any[];
    error: any;
}

export interface KnowledgeEntry {
    id?: string;
    title: string;
    content: string;
    keywords: string[];
    source: string;
    category?: string;
    created_at?: string;
}

export class SupabaseClient {
    private context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
    }

    private getUrl(): string {
        return vscode.workspace.getConfiguration('openclaw').get<string>('supabaseUrl') || '';
    }

    private getKey(): string {
        return vscode.workspace.getConfiguration('openclaw').get<string>('supabaseKey') || '';
    }

    private async restQuery(table: string, params: string = ''): Promise<any[]> {
        const url = this.getUrl();
        const key = this.getKey();
        if (!url || !key) return [];

        return new Promise((resolve, reject) => {
            const fullUrl = new URL(`${url}/rest/v1/${table}?${params}`);
            https.get(fullUrl.href, {
                headers: {
                    'apikey': key,
                    'Authorization': `Bearer ${key}`,
                    'Content-Type': 'application/json'
                },
                timeout: 15000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(data));
                    } catch {
                        resolve([]);
                    }
                });
            }).on('error', () => resolve([]));
        });
    }

    private async restInsert(table: string, body: any): Promise<any> {
        const url = this.getUrl();
        const key = this.getKey();
        if (!url || !key) throw new Error('Supabase não configurado');

        return new Promise((resolve, reject) => {
            const fullUrl = new URL(`${url}/rest/v1/${table}`);
            const bodyStr = JSON.stringify(body);

            const req = https.request(fullUrl.href, {
                method: 'POST',
                headers: {
                    'apikey': key,
                    'Authorization': `Bearer ${key}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation',
                    'Content-Length': Buffer.byteLength(bodyStr)
                },
                timeout: 15000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(data));
                    } catch {
                        resolve(null);
                    }
                });
            });
            req.on('error', reject);
            req.write(bodyStr);
            req.end();
        });
    }

    /**
     * Get the current tunnel URL from Supabase
     */
    async getTunnelUrl(): Promise<string | null> {
        const rows = await this.restQuery('tunnel_status', 'select=url&order=updated_at.desc&limit=1');
        return rows?.[0]?.url || null;
    }

    /**
     * Search knowledge base
     */
    async searchKnowledge(query: string): Promise<KnowledgeEntry[]> {
        const keywords = query.toLowerCase().split(/\s+/);
        // Use text search via Supabase
        const searchParam = `or=(title.ilike.*${encodeURIComponent(query)}*,content.ilike.*${encodeURIComponent(query)}*,keywords.cs.{${keywords.join(',')}})&limit=20`;
        return this.restQuery('agent_knowledge', searchParam);
    }

    /**
     * Add knowledge to the base
     */
    async addKnowledge(entry: KnowledgeEntry): Promise<void> {
        await this.restInsert('agent_knowledge', {
            title: entry.title,
            content: entry.content,
            keywords: entry.keywords,
            source: entry.source,
            category: entry.category || 'general'
        });
    }

    /**
     * Get agent memory entries
     */
    async getMemory(category?: string): Promise<any[]> {
        let params = 'select=*&order=importance.desc&limit=50';
        if (category) {
            params += `&category=eq.${encodeURIComponent(category)}`;
        }
        return this.restQuery('agent_memory', params);
    }

    /**
     * Get agent skills
     */
    async getSkills(): Promise<any[]> {
        return this.restQuery('agent_skills', 'select=*&order=name');
    }

    /**
     * Get error solutions
     */
    async getErrorSolutions(errorPattern?: string): Promise<any[]> {
        let params = 'select=*&order=success_count.desc&limit=20';
        if (errorPattern) {
            params += `&error_pattern=ilike.*${encodeURIComponent(errorPattern)}*`;
        }
        return this.restQuery('agent_error_solutions', params);
    }

    /**
     * Get all knowledge entries for tree view
     */
    async getAllKnowledge(): Promise<KnowledgeEntry[]> {
        return this.restQuery('agent_knowledge', 'select=*&order=created_at.desc&limit=100');
    }

    /**
     * Bulk ingest knowledge from academic sources
     */
    async bulkIngestKnowledge(entries: KnowledgeEntry[]): Promise<number> {
        let count = 0;
        for (const entry of entries) {
            try {
                await this.addKnowledge(entry);
                count++;
            } catch (e) {
                console.error(`Failed to ingest: ${entry.title}`, e);
            }
        }
        return count;
    }
}
