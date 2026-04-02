import * as vscode from 'vscode';
import { OpenClawClient, ChatMessage } from './openclawClient';
import { SupabaseClient, KnowledgeEntry } from './supabaseClient';
import { CYBER_SYSTEM_PROMPT } from './cyberPrompt';

export class ChatViewProvider implements vscode.WebviewViewProvider {
    private _view?: vscode.WebviewView;
    private messages: ChatMessage[] = [];
    private client: OpenClawClient;
    private supabase: SupabaseClient;
    private context: vscode.ExtensionContext;
    private isStreaming = false;

    constructor(context: vscode.ExtensionContext, client: OpenClawClient, supabase: SupabaseClient) {
        this.context = context;
        this.client = client;
        this.supabase = supabase;
    }

    resolveWebviewView(webviewView: vscode.WebviewView) {
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')]
        };
        webviewView.webview.html = this.getHtml(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {
                case 'sendMessage':
                    await this.sendMessage(data.message);
                    break;
                case 'newChat':
                    this.newChat();
                    break;
                case 'applyCode':
                    await this.applyCodeToEditor(data.code, data.language);
                    break;
                case 'copyCode':
                    await vscode.env.clipboard.writeText(data.code);
                    vscode.window.showInformationMessage('Código copiado!');
                    break;
                case 'insertInTerminal':
                    const terminal = vscode.window.activeTerminal || vscode.window.createTerminal('OpenClaw');
                    terminal.show();
                    terminal.sendText(data.command);
                    break;
            }
        });
    }

    async sendMessage(message: string) {
        if (this.isStreaming) {
            vscode.window.showWarningMessage('Aguarde a resposta anterior terminar...');
            return;
        }

        // Add context from current editor
        const editor = vscode.window.activeTextEditor;
        let contextInfo = '';
        if (editor) {
            const fileName = editor.document.fileName;
            const lang = editor.document.languageId;
            contextInfo = `[Contexto: arquivo aberto: ${fileName} (${lang})]`;
        }

        const userMsg: ChatMessage = { role: 'user', content: message };
        this.messages.push(userMsg);

        this._view?.webview.postMessage({
            type: 'addMessage',
            role: 'user',
            content: message
        });

        this.isStreaming = true;
        this._view?.webview.postMessage({ type: 'streamStart' });

        try {
            // Build enhanced system prompt with knowledge context
            const systemAddon = await this.buildSystemPrompt(message, contextInfo);

            let fullResponse = '';
            const stream = this.client.streamChat(this.messages, systemAddon);

            for await (const chunk of stream) {
                fullResponse += chunk;
                this._view?.webview.postMessage({
                    type: 'streamChunk',
                    content: chunk
                });
            }

            this.messages.push({ role: 'assistant', content: fullResponse });
            this._view?.webview.postMessage({ type: 'streamEnd' });

        } catch (error: any) {
            this._view?.webview.postMessage({
                type: 'error',
                message: error.message
            });
            vscode.window.showErrorMessage(`OpenClaw: ${error.message}`);
        } finally {
            this.isStreaming = false;
        }
    }

    newChat() {
        this.messages = [];
        this._view?.webview.postMessage({ type: 'clearChat' });
    }

    showKnowledgeResults(results: KnowledgeEntry[]) {
        const formatted = results.map(r =>
            `### ${r.title}\n${r.content}\n*Fonte: ${r.source}*\n*Tags: ${r.keywords?.join(', ')}*`
        ).join('\n\n---\n\n');

        this._view?.webview.postMessage({
            type: 'addMessage',
            role: 'assistant',
            content: `**Resultados da Base de Conhecimento:**\n\n${formatted}`
        });
    }

    private async buildSystemPrompt(userMessage: string, contextInfo: string): Promise<string> {
        let addon = CYBER_SYSTEM_PROMPT + '\n\n';

        if (contextInfo) {
            addon += contextInfo + '\n\n';
        }

        // Try to fetch relevant knowledge from Supabase
        try {
            const knowledge = await this.supabase.searchKnowledge(userMessage);
            if (knowledge.length > 0) {
                addon += '## Conhecimento Relevante da Base:\n';
                for (const k of knowledge.slice(0, 5)) {
                    addon += `- **${k.title}**: ${k.content?.substring(0, 500)}\n`;
                }
                addon += '\n';
            }

            // Fetch error solutions if the message looks like an error
            if (userMessage.toLowerCase().includes('erro') || userMessage.toLowerCase().includes('error') || userMessage.toLowerCase().includes('bug')) {
                const solutions = await this.supabase.getErrorSolutions(userMessage.substring(0, 100));
                if (solutions.length > 0) {
                    addon += '## Soluções Conhecidas para Erros Similares:\n';
                    for (const s of solutions.slice(0, 3)) {
                        addon += `- **${s.error_pattern}**: ${s.solution}\n`;
                    }
                    addon += '\n';
                }
            }
        } catch (e) {
            // Knowledge base not available - continue without it
        }

        return addon;
    }

    private async applyCodeToEditor(code: string, language: string) {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            const selection = editor.selection;
            await editor.edit(editBuilder => {
                if (selection.isEmpty) {
                    editBuilder.insert(selection.start, code);
                } else {
                    editBuilder.replace(selection, code);
                }
            });
        } else {
            const doc = await vscode.workspace.openTextDocument({
                content: code,
                language: language || 'plaintext'
            });
            await vscode.window.showTextDocument(doc);
        }
    }

    private getHtml(webview: vscode.Webview): string {
        return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-openclaw2024'; font-src ${webview.cspSource};">
    <style>
        :root {
            --bg-primary: #0a0a0f;
            --bg-secondary: #12121a;
            --bg-tertiary: #1a1a2e;
            --accent: #7c6cf7;
            --accent-dim: #5a4fd4;
            --accent-glow: rgba(124, 108, 247, 0.3);
            --text-primary: #e8e6f0;
            --text-secondary: #9896a8;
            --text-muted: #6b6980;
            --border: #2a2a3e;
            --success: #4ade80;
            --error: #f87171;
            --warning: #fbbf24;
            --user-bg: #1e1b4b;
            --assistant-bg: #12121a;
            --code-bg: #0d0d14;
        }

        * { margin: 0; padding: 0; box-sizing: border-box; }

        body {
            font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
            background: var(--bg-primary);
            color: var(--text-primary);
            height: 100vh;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }

        /* Header */
        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: var(--bg-secondary);
            border-bottom: 1px solid var(--border);
        }

        .header-title {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 13px;
            font-weight: 600;
            color: var(--accent);
        }

        .header-title .dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: var(--success);
            animation: pulse 2s infinite;
        }

        @keyframes pulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.5; }
        }

        .header-actions button {
            background: none;
            border: 1px solid var(--border);
            color: var(--text-secondary);
            padding: 4px 8px;
            border-radius: 4px;
            cursor: pointer;
            font-size: 11px;
        }

        .header-actions button:hover {
            border-color: var(--accent);
            color: var(--accent);
        }

        /* Messages area */
        .messages {
            flex: 1;
            overflow-y: auto;
            padding: 12px;
            scroll-behavior: smooth;
        }

        .messages::-webkit-scrollbar { width: 6px; }
        .messages::-webkit-scrollbar-track { background: transparent; }
        .messages::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }

        .message {
            margin-bottom: 12px;
            padding: 10px 14px;
            border-radius: 12px;
            font-size: 13px;
            line-height: 1.6;
            animation: fadeIn 0.3s ease;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(8px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .message.user {
            background: var(--user-bg);
            border: 1px solid rgba(124, 108, 247, 0.2);
            margin-left: 20px;
        }

        .message.assistant {
            background: var(--assistant-bg);
            border: 1px solid var(--border);
            margin-right: 10px;
        }

        .message.error {
            background: rgba(248, 113, 113, 0.1);
            border: 1px solid rgba(248, 113, 113, 0.3);
            color: var(--error);
        }

        .message-label {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 4px;
        }

        .message.user .message-label { color: var(--accent); }
        .message.assistant .message-label { color: var(--success); }

        /* Code blocks */
        .message pre {
            background: var(--code-bg);
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 12px;
            margin: 8px 0;
            overflow-x: auto;
            position: relative;
            font-size: 12px;
        }

        .message code {
            font-family: 'Fira Code', 'JetBrains Mono', 'Cascadia Code', monospace;
            font-size: 12px;
        }

        .message pre code {
            color: var(--text-primary);
        }

        .message p code {
            background: var(--code-bg);
            padding: 2px 6px;
            border-radius: 4px;
            color: var(--accent);
        }

        .code-actions {
            display: flex;
            gap: 4px;
            margin-top: 4px;
        }

        .code-actions button {
            background: var(--bg-tertiary);
            border: 1px solid var(--border);
            color: var(--text-secondary);
            padding: 3px 8px;
            border-radius: 4px;
            cursor: pointer;
            font-size: 10px;
        }

        .code-actions button:hover {
            border-color: var(--accent);
            color: var(--accent);
        }

        /* Streaming indicator */
        .typing-indicator {
            display: none;
            padding: 10px 14px;
            color: var(--text-muted);
            font-size: 12px;
        }

        .typing-indicator.active {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .typing-dots span {
            width: 6px;
            height: 6px;
            background: var(--accent);
            border-radius: 50%;
            display: inline-block;
            animation: typing 1.4s infinite;
        }

        .typing-dots span:nth-child(2) { animation-delay: 0.2s; }
        .typing-dots span:nth-child(3) { animation-delay: 0.4s; }

        @keyframes typing {
            0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
            30% { transform: translateY(-4px); opacity: 1; }
        }

        /* Welcome screen */
        .welcome {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 30px 20px;
            text-align: center;
            color: var(--text-secondary);
        }

        .welcome h2 {
            color: var(--accent);
            font-size: 18px;
            margin-bottom: 8px;
        }

        .welcome p {
            font-size: 12px;
            margin-bottom: 16px;
            line-height: 1.5;
        }

        .quick-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            justify-content: center;
        }

        .quick-actions button {
            background: var(--bg-tertiary);
            border: 1px solid var(--border);
            color: var(--text-secondary);
            padding: 6px 12px;
            border-radius: 8px;
            cursor: pointer;
            font-size: 11px;
            transition: all 0.2s;
        }

        .quick-actions button:hover {
            border-color: var(--accent);
            color: var(--accent);
            background: rgba(124, 108, 247, 0.1);
        }

        /* Input area */
        .input-area {
            padding: 8px 12px;
            background: var(--bg-secondary);
            border-top: 1px solid var(--border);
        }

        .input-wrapper {
            display: flex;
            gap: 6px;
            align-items: flex-end;
        }

        .input-wrapper textarea {
            flex: 1;
            background: var(--bg-tertiary);
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 8px 12px;
            color: var(--text-primary);
            font-family: inherit;
            font-size: 13px;
            resize: none;
            min-height: 36px;
            max-height: 120px;
            outline: none;
            transition: border-color 0.2s;
        }

        .input-wrapper textarea:focus {
            border-color: var(--accent);
            box-shadow: 0 0 0 2px var(--accent-glow);
        }

        .input-wrapper textarea::placeholder {
            color: var(--text-muted);
        }

        .send-btn {
            background: var(--accent);
            border: none;
            color: white;
            width: 36px;
            height: 36px;
            border-radius: 8px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
            flex-shrink: 0;
        }

        .send-btn:hover { background: var(--accent-dim); }
        .send-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .model-selector {
            font-size: 10px;
            color: var(--text-muted);
            margin-top: 4px;
            text-align: right;
        }
    </style>
</head>
<body>
    <div class="header">
        <div class="header-title">
            <span class="dot"></span>
            OpenClaw Agent
        </div>
        <div class="header-actions">
            <button onclick="newChat()">Nova Conversa</button>
        </div>
    </div>

    <div class="messages" id="messages">
        <div class="welcome" id="welcome">
            <h2>🦅 OpenClaw Agent</h2>
            <p>Seu agente pessoal de codificação avançada.<br>
            Cybersegurança • Automação • Análise de Código</p>
            <div class="quick-actions">
                <button onclick="quickAction('Analise vulnerabilidades neste projeto')">🔒 Segurança</button>
                <button onclick="quickAction('Explique o código do arquivo aberto')">📖 Explicar</button>
                <button onclick="quickAction('Refatore o código selecionado')">⚡ Refatorar</button>
                <button onclick="quickAction('Busque na base de conhecimento sobre exploits recentes')">🧠 Knowledge</button>
                <button onclick="quickAction('Execute um scan de porta na rede local')">🌐 Network</button>
                <button onclick="quickAction('Crie um script de automação para...')">🤖 Automação</button>
            </div>
        </div>

        <div class="typing-indicator" id="typing">
            <div class="typing-dots">
                <span></span><span></span><span></span>
            </div>
            <span>OpenClaw está processando...</span>
        </div>
    </div>

    <div class="input-area">
        <div class="input-wrapper">
            <textarea
                id="input"
                placeholder="Pergunte qualquer coisa... (Shift+Enter para nova linha)"
                rows="1"
            ></textarea>
            <button class="send-btn" id="sendBtn" onclick="send()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="22" y1="2" x2="11" y2="13"></line>
                    <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                </svg>
            </button>
        </div>
        <div class="model-selector" id="modelInfo">deepseek-chat</div>
    </div>

    <script nonce="openclaw2024">
        const vscode = acquireVsCodeApi();
        const messagesDiv = document.getElementById('messages');
        const welcomeDiv = document.getElementById('welcome');
        const typingDiv = document.getElementById('typing');
        const input = document.getElementById('input');
        const sendBtn = document.getElementById('sendBtn');

        let currentStreamDiv = null;
        let isStreaming = false;

        function send() {
            const msg = input.value.trim();
            if (!msg || isStreaming) return;
            input.value = '';
            input.style.height = 'auto';
            vscode.postMessage({ type: 'sendMessage', message: msg });
        }

        function newChat() {
            vscode.postMessage({ type: 'newChat' });
        }

        function quickAction(action) {
            input.value = action;
            send();
        }

        function escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        function formatMessage(content) {
            // Process code blocks
            let formatted = content.replace(/\`\`\`(\\w*)\n([\\s\\S]*?)\`\`\`/g, (match, lang, code) => {
                const id = 'code-' + Math.random().toString(36).substr(2, 9);
                return '<pre><code class="language-' + escapeHtml(lang) + '" id="' + id + '">' +
                    escapeHtml(code) + '</code></pre>' +
                    '<div class="code-actions">' +
                    '<button onclick="copyCode(\\'' + id + '\\')">📋 Copiar</button>' +
                    '<button onclick="applyCode(\\'' + id + '\\', \\'' + escapeHtml(lang) + '\\')">📝 Aplicar no Editor</button>' +
                    '<button onclick="runInTerminal(\\'' + id + '\\')">▶ Terminal</button>' +
                    '</div>';
            });

            // Inline code
            formatted = formatted.replace(/\`([^\`]+)\`/g, '<code>$1</code>');

            // Bold
            formatted = formatted.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');

            // Italic
            formatted = formatted.replace(/\\*([^*]+)\\*/g, '<em>$1</em>');

            // Line breaks
            formatted = formatted.replace(/\\n/g, '<br>');

            return formatted;
        }

        function addMessage(role, content) {
            if (welcomeDiv) welcomeDiv.style.display = 'none';

            const div = document.createElement('div');
            div.className = 'message ' + role;
            div.innerHTML =
                '<div class="message-label">' + (role === 'user' ? '👤 Você' : '🦅 OpenClaw') + '</div>' +
                '<div class="message-content">' + formatMessage(content) + '</div>';

            messagesDiv.insertBefore(div, typingDiv);
            scrollToBottom();
            return div;
        }

        function scrollToBottom() {
            messagesDiv.scrollTop = messagesDiv.scrollHeight;
        }

        function copyCode(id) {
            const el = document.getElementById(id);
            if (el) {
                vscode.postMessage({ type: 'copyCode', code: el.textContent });
            }
        }

        function applyCode(id, language) {
            const el = document.getElementById(id);
            if (el) {
                vscode.postMessage({ type: 'applyCode', code: el.textContent, language: language });
            }
        }

        function runInTerminal(id) {
            const el = document.getElementById(id);
            if (el) {
                vscode.postMessage({ type: 'insertInTerminal', command: el.textContent });
            }
        }

        // Auto-resize textarea
        input.addEventListener('input', () => {
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 120) + 'px';
        });

        // Enter to send, Shift+Enter for newline
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
            }
        });

        // Handle messages from extension
        window.addEventListener('message', (event) => {
            const data = event.data;

            switch (data.type) {
                case 'addMessage':
                    addMessage(data.role, data.content);
                    break;

                case 'streamStart':
                    isStreaming = true;
                    sendBtn.disabled = true;
                    typingDiv.classList.add('active');

                    if (welcomeDiv) welcomeDiv.style.display = 'none';

                    currentStreamDiv = document.createElement('div');
                    currentStreamDiv.className = 'message assistant';
                    currentStreamDiv.innerHTML =
                        '<div class="message-label">🦅 OpenClaw</div>' +
                        '<div class="message-content"></div>';
                    messagesDiv.insertBefore(currentStreamDiv, typingDiv);
                    break;

                case 'streamChunk':
                    if (currentStreamDiv) {
                        const contentDiv = currentStreamDiv.querySelector('.message-content');
                        if (contentDiv) {
                            contentDiv.innerHTML = formatMessage(
                                (contentDiv.getAttribute('data-raw') || '') + data.content
                            );
                            contentDiv.setAttribute('data-raw',
                                (contentDiv.getAttribute('data-raw') || '') + data.content
                            );
                        }
                        scrollToBottom();
                    }
                    break;

                case 'streamEnd':
                    isStreaming = false;
                    sendBtn.disabled = false;
                    typingDiv.classList.remove('active');
                    currentStreamDiv = null;
                    scrollToBottom();
                    break;

                case 'error':
                    isStreaming = false;
                    sendBtn.disabled = false;
                    typingDiv.classList.remove('active');

                    const errorDiv = document.createElement('div');
                    errorDiv.className = 'message error';
                    errorDiv.innerHTML =
                        '<div class="message-label">⚠️ Erro</div>' +
                        '<div class="message-content">' + escapeHtml(data.message) + '</div>';
                    messagesDiv.insertBefore(errorDiv, typingDiv);
                    scrollToBottom();

                    if (currentStreamDiv) {
                        currentStreamDiv = null;
                    }
                    break;

                case 'clearChat':
                    const allMessages = messagesDiv.querySelectorAll('.message');
                    allMessages.forEach(m => m.remove());
                    if (welcomeDiv) welcomeDiv.style.display = 'flex';
                    break;
            }
        });

        // Focus input on load
        input.focus();
    </script>
</body>
</html>`;
    }
}
