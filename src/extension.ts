import * as vscode from 'vscode';
import { OpenClawClient } from './openclawClient';
import { ChatViewProvider } from './chatProvider';
import { KnowledgeTreeProvider } from './knowledgeTree';
import { SupabaseClient } from './supabaseClient';
import { runFullIngestion, runSelectiveIngestion, getAvailableSources } from './knowledgeIngestion';

let client: OpenClawClient;
let supabase: SupabaseClient;
let statusBarItem: vscode.StatusBarItem;

export async function activate(context: vscode.ExtensionContext) {
    console.log('OpenClaw Agent ativado!');

    // Initialize clients
    client = new OpenClawClient(context);
    supabase = new SupabaseClient(context);

    // Auto-resolve tunnel URL on startup
    await autoResolveUrl();

    // Status bar
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    statusBarItem.text = '$(radio-tower) OpenClaw';
    statusBarItem.tooltip = 'OpenClaw Agent - Clique para status';
    statusBarItem.command = 'openclaw.status';
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);

    // Chat webview provider
    const chatProvider = new ChatViewProvider(context, client, supabase);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('openclaw.chatView', chatProvider, {
            webviewOptions: { retainContextWhenHidden: true }
        })
    );

    // Knowledge tree provider
    const knowledgeTree = new KnowledgeTreeProvider(supabase);
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider('openclaw.knowledgeView', knowledgeTree)
    );

    // Register commands
    context.subscriptions.push(
        vscode.commands.registerCommand('openclaw.sendMessage', async () => {
            const msg = await vscode.window.showInputBox({
                prompt: 'Mensagem para o OpenClaw Agent',
                placeHolder: 'Pergunte qualquer coisa sobre código, segurança, etc...'
            });
            if (msg) {
                chatProvider.sendMessage(msg);
            }
        }),

        vscode.commands.registerCommand('openclaw.newChat', () => {
            chatProvider.newChat();
        }),

        vscode.commands.registerCommand('openclaw.explainCode', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) return;
            const lang = editor.document.languageId;
            chatProvider.sendMessage(
                `Explique detalhadamente este código ${lang}:\n\`\`\`${lang}\n${selection}\n\`\`\``
            );
        }),

        vscode.commands.registerCommand('openclaw.refactorCode', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) return;
            const lang = editor.document.languageId;
            chatProvider.sendMessage(
                `Refatore este código ${lang} para melhor performance, legibilidade e segurança. Aplique as melhores práticas:\n\`\`\`${lang}\n${selection}\n\`\`\``
            );
        }),

        vscode.commands.registerCommand('openclaw.findVulnerabilities', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) return;
            const lang = editor.document.languageId;
            chatProvider.sendMessage(
                `Analise este código ${lang} em busca de vulnerabilidades de segurança (OWASP Top 10, CWE, CVE). Liste cada vulnerabilidade encontrada, sua severidade (Critical/High/Medium/Low), e como corrigir:\n\`\`\`${lang}\n${selection}\n\`\`\``
            );
        }),

        vscode.commands.registerCommand('openclaw.queryKnowledge', async () => {
            const query = await vscode.window.showInputBox({
                prompt: 'Buscar na base de conhecimento',
                placeHolder: 'Ex: buffer overflow, sql injection, reverse shell...'
            });
            if (query) {
                const results = await supabase.searchKnowledge(query);
                if (results.length > 0) {
                    chatProvider.showKnowledgeResults(results);
                } else {
                    vscode.window.showInformationMessage('Nenhum resultado encontrado na base de conhecimento.');
                }
            }
        }),

        vscode.commands.registerCommand('openclaw.ingestKnowledge', async () => {
            const title = await vscode.window.showInputBox({ prompt: 'Título do conhecimento' });
            if (!title) return;
            const content = await vscode.window.showInputBox({ prompt: 'Conteúdo/descrição', placeHolder: 'Descrição detalhada...' });
            if (!content) return;
            const keywords = await vscode.window.showInputBox({ prompt: 'Palavras-chave (separadas por vírgula)' });
            const source = await vscode.window.showInputBox({ prompt: 'Fonte (opcional)', placeHolder: 'URL, livro, paper...' });

            await supabase.addKnowledge({
                title,
                content,
                keywords: keywords?.split(',').map(k => k.trim()) || [],
                source: source || 'manual'
            });
            vscode.window.showInformationMessage(`Conhecimento "${title}" adicionado à base!`);
            knowledgeTree.refresh();
        }),

        vscode.commands.registerCommand('openclaw.configure', async () => {
            const options = ['URL do Servidor', 'Token de Autenticação', 'Supabase URL', 'Supabase Key', 'Modelo Padrão'];
            const selected = await vscode.window.showQuickPick(options, { placeHolder: 'O que deseja configurar?' });

            if (!selected) return;
            const config = vscode.workspace.getConfiguration('openclaw');

            switch (selected) {
                case 'URL do Servidor': {
                    const url = await vscode.window.showInputBox({
                        prompt: 'URL do servidor OpenClaw',
                        value: config.get('serverUrl') || '',
                        placeHolder: 'https://xxx.trycloudflare.com'
                    });
                    if (url) await config.update('serverUrl', url, vscode.ConfigurationTarget.Global);
                    break;
                }
                case 'Token de Autenticação': {
                    const token = await vscode.window.showInputBox({
                        prompt: 'Token de autenticação',
                        password: true,
                        value: config.get('authToken') || ''
                    });
                    if (token) await config.update('authToken', token, vscode.ConfigurationTarget.Global);
                    break;
                }
                case 'Supabase URL': {
                    const url = await vscode.window.showInputBox({
                        prompt: 'Supabase URL',
                        value: config.get('supabaseUrl') || ''
                    });
                    if (url) await config.update('supabaseUrl', url, vscode.ConfigurationTarget.Global);
                    break;
                }
                case 'Supabase Key': {
                    const key = await vscode.window.showInputBox({
                        prompt: 'Supabase Service Key',
                        password: true,
                        value: config.get('supabaseKey') || ''
                    });
                    if (key) await config.update('supabaseKey', key, vscode.ConfigurationTarget.Global);
                    break;
                }
                case 'Modelo Padrão': {
                    const model = await vscode.window.showQuickPick(
                        ['deepseek-chat', 'deepseek-reasoner', 'gemini-2.5-flash', 'gemini-2.5-pro'],
                        { placeHolder: 'Escolha o modelo padrão' }
                    );
                    if (model) await config.update('model', model, vscode.ConfigurationTarget.Global);
                    break;
                }
            }
        }),

        vscode.commands.registerCommand('openclaw.bulkIngest', async () => {
            const confirm = await vscode.window.showWarningMessage(
                'Isso irá buscar dados de 14 fontes acadêmicas e de cybersegurança (NVD, ATT&CK, CWE, OWASP, ArXiv, etc). Pode levar vários minutos. Continuar?',
                'Sim, Ingerir Tudo', 'Cancelar'
            );
            if (confirm !== 'Sim, Ingerir Tudo') return;

            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: 'OpenClaw: Ingerindo bases de conhecimento',
                cancellable: true
            }, async (progress, token) => {
                const result = await runFullIngestion(supabase, progress, token);
                const summary = result.sources.map(s =>
                    `${s.source}: ${s.ingested}/${s.total} (${s.errors} erros)`
                ).join('\n');
                vscode.window.showInformationMessage(
                    `Ingestão completa!\nTotal: ${result.ingested}/${result.total} entradas\nErros: ${result.errors}\n\nDetalhes:\n${summary}`
                );
                knowledgeTree.refresh();
            });
        }),

        vscode.commands.registerCommand('openclaw.selectiveIngest', async () => {
            const sources = getAvailableSources();
            const selected = await vscode.window.showQuickPick(
                sources.map(s => ({ label: s })),
                { placeHolder: 'Selecione as fontes para ingerir', canPickMany: true }
            );
            if (!selected || selected.length === 0) return;

            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: 'OpenClaw: Ingerindo bases selecionadas',
                cancellable: true
            }, async (progress, token) => {
                const result = await runSelectiveIngestion(
                    supabase, selected.map(s => s.label), progress, token
                );
                vscode.window.showInformationMessage(
                    `Ingestão seletiva completa! ${result.ingested}/${result.total} entradas (${result.errors} erros)`
                );
                knowledgeTree.refresh();
            });
        }),

        vscode.commands.registerCommand('openclaw.listSources', async () => {
            const sources = getAvailableSources();
            const panel = vscode.window.createWebviewPanel(
                'openclawSources', 'OpenClaw - Fontes Acadêmicas',
                vscode.ViewColumn.One, {}
            );
            panel.webview.html = `<!DOCTYPE html><html><head><style>
                body { font-family: var(--vscode-font-family); background: #0a0a0f; color: #e0e0e0; padding: 20px; }
                h1 { color: #7c6cf7; } .source { background: #1a1a2e; padding: 12px; margin: 8px 0; border-radius: 8px; border-left: 3px solid #7c6cf7; }
                .num { color: #7c6cf7; font-weight: bold; }
            </style></head><body>
                <h1>🎓 Fontes Acadêmicas & Cybersegurança</h1>
                <p>Total: <strong>${sources.length}</strong> fontes verificadas e gratuitas</p>
                ${sources.map((s, i) => `<div class="source"><span class="num">${i + 1}.</span> ${s}</div>`).join('')}
                <p style="margin-top:20px;color:#888;">Use o comando "Ingerir TODAS as Bases" ou "Ingerir Bases Selecionadas" para popular o Supabase.</p>
            </body></html>`;
        }),

        vscode.commands.registerCommand('openclaw.status', async () => {
            try {
                const health = await client.checkHealth();
                const tunnelUrl = client.getServerUrl();
                const model = vscode.workspace.getConfiguration('openclaw').get('model');

                statusBarItem.text = '$(radio-tower) OpenClaw ✓';
                statusBarItem.backgroundColor = undefined;

                vscode.window.showInformationMessage(
                    `OpenClaw Agent Online\n` +
                    `Servidor: ${tunnelUrl}\n` +
                    `Modelo: ${model}\n` +
                    `Status: ${health.status}`
                );
            } catch (e: any) {
                statusBarItem.text = '$(radio-tower) OpenClaw ✗';
                statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
                vscode.window.showErrorMessage(`OpenClaw Offline: ${e.message}`);
            }
        })
    );

    // Check connection periodically
    setInterval(async () => {
        try {
            await client.checkHealth();
            statusBarItem.text = '$(radio-tower) OpenClaw ✓';
            statusBarItem.backgroundColor = undefined;
        } catch {
            statusBarItem.text = '$(radio-tower) OpenClaw ✗';
            statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
            // Try to re-resolve tunnel URL
            await autoResolveUrl();
        }
    }, 60000);

    vscode.window.showInformationMessage('OpenClaw Agent pronto! 🦅');
}

async function autoResolveUrl() {
    const config = vscode.workspace.getConfiguration('openclaw');
    if (!config.get<boolean>('autoResolveUrl')) return;

    try {
        const url = await supabase.getTunnelUrl();
        if (url) {
            await config.update('serverUrl', url, vscode.ConfigurationTarget.Global);
            console.log(`OpenClaw: Tunnel URL resolvida: ${url}`);
        }
    } catch (e) {
        console.log('OpenClaw: Não foi possível resolver tunnel URL automaticamente');
    }
}

export function deactivate() {
    console.log('OpenClaw Agent desativado.');
}
