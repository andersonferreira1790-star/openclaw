import * as vscode from 'vscode';
import { SupabaseClient, KnowledgeEntry } from './supabaseClient';

export class KnowledgeTreeProvider implements vscode.TreeDataProvider<KnowledgeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<KnowledgeItem | undefined | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private supabase: SupabaseClient;
    private items: KnowledgeItem[] = [];

    constructor(supabase: SupabaseClient) {
        this.supabase = supabase;
        this.loadItems();
    }

    refresh() {
        this.loadItems();
    }

    private async loadItems() {
        try {
            const knowledge = await this.supabase.getAllKnowledge();
            // Group by category
            const categories = new Map<string, KnowledgeEntry[]>();
            for (const k of knowledge) {
                const cat = k.category || 'general';
                if (!categories.has(cat)) categories.set(cat, []);
                categories.get(cat)!.push(k);
            }

            this.items = [];
            for (const [cat, entries] of categories) {
                const categoryItem = new KnowledgeItem(
                    `📁 ${cat} (${entries.length})`,
                    vscode.TreeItemCollapsibleState.Collapsed,
                    cat
                );
                categoryItem.children = entries.map(e =>
                    new KnowledgeItem(
                        e.title,
                        vscode.TreeItemCollapsibleState.None,
                        undefined,
                        e
                    )
                );
                this.items.push(categoryItem);
            }
        } catch {
            this.items = [new KnowledgeItem(
                'Configurar Supabase para ver conhecimento',
                vscode.TreeItemCollapsibleState.None
            )];
        }

        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: KnowledgeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: KnowledgeItem): KnowledgeItem[] {
        if (element) {
            return element.children || [];
        }
        return this.items;
    }
}

class KnowledgeItem extends vscode.TreeItem {
    children?: KnowledgeItem[];

    constructor(
        label: string,
        collapsibleState: vscode.TreeItemCollapsibleState,
        category?: string,
        entry?: KnowledgeEntry
    ) {
        super(label, collapsibleState);

        if (entry) {
            this.tooltip = `${entry.title}\n\n${entry.content?.substring(0, 300) || ''}\n\nFonte: ${entry.source}\nTags: ${entry.keywords?.join(', ')}`;
            this.description = entry.source || '';
            this.iconPath = new vscode.ThemeIcon('book');
        } else if (category) {
            this.iconPath = new vscode.ThemeIcon('folder-library');
        }
    }
}
