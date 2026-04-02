import * as vscode from 'vscode';
import * as https from 'https';
import * as http from 'http';
import { SupabaseClient, KnowledgeEntry } from './supabaseClient';

/**
 * Knowledge Ingestion System
 * Fetches data from 40+ free public academic and cybersecurity sources
 * and populates the Supabase knowledge base for the OpenClaw agent.
 */

interface IngestionProgress {
    source: string;
    total: number;
    ingested: number;
    errors: number;
}

function httpGet(url: string, headers?: Record<string, string>): Promise<string> {
    return new Promise((resolve, reject) => {
        const parsedUrl = new URL(url);
        const mod = parsedUrl.protocol === 'https:' ? https : http;
        mod.get(url, {
            headers: {
                'User-Agent': 'OpenClaw-Agent/1.0 (academic-research)',
                'Accept': 'application/json',
                ...headers
            },
            timeout: 60000
        }, (res) => {
            if (res.statusCode === 301 || res.statusCode === 302) {
                const loc = res.headers.location;
                if (loc) return httpGet(loc, headers).then(resolve).catch(reject);
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(data));
        }).on('error', reject);
    });
}

function parseJson(raw: string): any {
    try { return JSON.parse(raw); } catch { return null; }
}

function sleep(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
}

// ================================================================
// INDIVIDUAL SOURCE INGESTORS
// ================================================================

/**
 * 1. CISA KEV - Known Exploited Vulnerabilities (CRITICAL)
 */
async function ingestCISAKEV(): Promise<KnowledgeEntry[]> {
    const raw = await httpGet('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
    const data = parseJson(raw);
    if (!data?.vulnerabilities) return [];

    return data.vulnerabilities.slice(0, 500).map((v: any) => ({
        title: `[KEV] ${v.cveID}: ${v.vulnerabilityName}`,
        content: `Vulnerabilidade explorada ativamente.\n` +
            `Vendor: ${v.vendorProject}\nProduto: ${v.product}\n` +
            `Descrição: ${v.shortDescription}\n` +
            `Ação requerida: ${v.requiredAction}\n` +
            `Deadline: ${v.dueDate}\nNotas: ${v.notes || 'N/A'}`,
        keywords: ['kev', 'cisa', 'exploited', v.cveID?.toLowerCase(), v.vendorProject?.toLowerCase(), v.product?.toLowerCase()].filter(Boolean),
        source: `CISA KEV - ${v.cveID}`,
        category: 'vulnerability-active'
    }));
}

/**
 * 2. NVD - Top Recent CVEs
 */
async function ingestNVD(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const searches = [
        'remote code execution',
        'SQL injection',
        'cross site scripting',
        'buffer overflow',
        'privilege escalation',
        'authentication bypass',
        'path traversal',
        'command injection',
        'server side request forgery',
        'deserialization'
    ];

    for (const kw of searches) {
        try {
            const raw = await httpGet(
                `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=${encodeURIComponent(kw)}&resultsPerPage=20`
            );
            const data = parseJson(raw);
            if (!data?.vulnerabilities) continue;

            for (const item of data.vulnerabilities) {
                const cve = item.cve;
                if (!cve) continue;

                const desc = cve.descriptions?.find((d: any) => d.lang === 'en')?.value || '';
                const cvss = cve.metrics?.cvssMetricV31?.[0]?.cvssData;
                const baseScore = cvss?.baseScore || cve.metrics?.cvssMetricV2?.[0]?.cvssData?.baseScore || 'N/A';
                const severity = cvss?.baseSeverity || 'UNKNOWN';
                const references = (cve.references || []).slice(0, 3).map((r: any) => r.url).join('\n');
                const weaknesses = (cve.weaknesses || []).flatMap((w: any) =>
                    (w.description || []).map((d: any) => d.value)
                );

                entries.push({
                    title: `[NVD] ${cve.id}: ${desc.substring(0, 100)}...`,
                    content: `CVE: ${cve.id}\nCVSS: ${baseScore} (${severity})\n` +
                        `CWE: ${weaknesses.join(', ') || 'N/A'}\n` +
                        `Descrição: ${desc}\n` +
                        `Referências:\n${references}`,
                    keywords: ['nvd', 'cve', kw.toLowerCase(), cve.id?.toLowerCase(), ...weaknesses.map((w: string) => w.toLowerCase())].filter(Boolean),
                    source: `NVD - ${cve.id}`,
                    category: 'vulnerability'
                });
            }
            await sleep(2000); // NVD rate limit: 50 req/30s
        } catch (e) {
            console.error(`NVD search "${kw}" failed:`, e);
        }
    }
    return entries;
}

/**
 * 3. MITRE ATT&CK Enterprise (STIX 2.1)
 */
async function ingestATTACK(): Promise<KnowledgeEntry[]> {
    const raw = await httpGet('https://raw.githubusercontent.com/mitre/cti/master/enterprise-attack/enterprise-attack.json');
    const data = parseJson(raw);
    if (!data?.objects) return [];

    const entries: KnowledgeEntry[] = [];
    const techniques = data.objects.filter((o: any) => o.type === 'attack-pattern');

    for (const tech of techniques.slice(0, 400)) {
        const externalId = tech.external_references?.find((r: any) => r.source_name === 'mitre-attack')?.external_id || '';
        const platforms = (tech.x_mitre_platforms || []).join(', ');
        const killChain = (tech.kill_chain_phases || []).map((p: any) => p.phase_name).join(' → ');
        const detection = tech.x_mitre_detection || '';

        entries.push({
            title: `[ATT&CK] ${externalId}: ${tech.name}`,
            content: `Técnica: ${tech.name}\nID: ${externalId}\n` +
                `Descrição: ${tech.description || 'N/A'}\n` +
                `Plataformas: ${platforms}\n` +
                `Kill Chain: ${killChain}\n` +
                `Detecção: ${detection.substring(0, 500)}`,
            keywords: ['mitre', 'attack', 'ttp', externalId?.toLowerCase(), tech.name?.toLowerCase(), ...platforms.split(', ').map((p: string) => p.toLowerCase())].filter(Boolean),
            source: `MITRE ATT&CK - ${externalId}`,
            category: 'attack-technique'
        });
    }
    return entries;
}

/**
 * 4. MITRE D3FEND - Defensive Techniques
 */
async function ingestD3FEND(): Promise<KnowledgeEntry[]> {
    const raw = await httpGet('https://d3fend.mitre.org/api/ontology/inference/d3fend-full-mappings.json');
    const data = parseJson(raw);
    if (!data) return [];

    const entries: KnowledgeEntry[] = [];
    const bindings = data?.results?.bindings || [];

    for (const b of bindings.slice(0, 200)) {
        const defTech = b.def_tech?.value || '';
        const defLabel = b.def_tech_label?.value || '';
        const attTech = b.off_tech?.value || '';
        const attLabel = b.off_tech_label?.value || '';
        const artRef = b.def_artifact_ref?.value || '';

        if (!defLabel) continue;

        entries.push({
            title: `[D3FEND] ${defLabel}`,
            content: `Técnica Defensiva: ${defLabel}\n` +
                `URI: ${defTech}\n` +
                `Contra ATT&CK: ${attLabel}\n` +
                `Artefato: ${artRef}`,
            keywords: ['d3fend', 'defense', 'mitigation', defLabel?.toLowerCase(), attLabel?.toLowerCase()].filter(Boolean),
            source: `MITRE D3FEND`,
            category: 'defensive-technique'
        });
    }
    return entries;
}

/**
 * 5. OWASP Cheat Sheet Series (key sheets)
 */
async function ingestOWASPCheatSheets(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const criticalSheets = [
        'Authentication_Cheat_Sheet', 'Authorization_Cheat_Sheet', 'SQL_Injection_Prevention_Cheat_Sheet',
        'Cross-Site_Request_Forgery_Prevention_Cheat_Sheet', 'Cross_Site_Scripting_Prevention_Cheat_Sheet',
        'Input_Validation_Cheat_Sheet', 'Injection_Prevention_Cheat_Sheet',
        'Server_Side_Request_Forgery_Prevention_Cheat_Sheet', 'Deserialization_Cheat_Sheet',
        'File_Upload_Cheat_Sheet', 'Cryptographic_Storage_Cheat_Sheet',
        'Session_Management_Cheat_Sheet', 'Password_Storage_Cheat_Sheet',
        'JSON_Web_Token_for_Java_Cheat_Sheet', 'REST_Security_Cheat_Sheet',
        'GraphQL_Cheat_Sheet', 'Docker_Security_Cheat_Sheet', 'Kubernetes_Security_Cheat_Sheet',
        'Microservices_Security_Cheat_Sheet', 'Logging_Cheat_Sheet',
        'Error_Handling_Cheat_Sheet', 'Transport_Layer_Security_Cheat_Sheet',
        'Content_Security_Policy_Cheat_Sheet', 'HTTP_Strict_Transport_Security_Cheat_Sheet',
        'Clickjacking_Defense_Cheat_Sheet', 'DOM_based_XSS_Prevention_Cheat_Sheet',
        'Vulnerable_Dependency_Management_Cheat_Sheet', 'XML_External_Entity_Prevention_Cheat_Sheet',
        'OS_Command_Injection_Defense_Cheat_Sheet', 'Race_Condition_Cheat_Sheet',
        'Mass_Assignment_Cheat_Sheet', 'Forgot_Password_Cheat_Sheet',
        'Multifactor_Authentication_Cheat_Sheet',
        'Secrets_Management_Cheat_Sheet', 'Key_Management_Cheat_Sheet',
        'TLS_Cipher_String_Cheat_Sheet', 'SAML_Security_Cheat_Sheet',
        'Securing_Cascading_Style_Sheets_Cheat_Sheet', 'Third_Party_Javascript_Management_Cheat_Sheet',
        'Unvalidated_Redirects_and_Forwards_Cheat_Sheet', 'Web_Service_Security_Cheat_Sheet',
        'Access_Control_Cheat_Sheet', 'Attack_Surface_Analysis_Cheat_Sheet',
        'Threat_Modeling_Cheat_Sheet', 'Abuse_Case_Cheat_Sheet',
        'Infrastructure_as_Code_Security_Cheat_Sheet', 'Nodejs_Security_Cheat_Sheet',
        'Ruby_on_Rails_Cheat_Sheet', 'Django_Security_Cheat_Sheet',
        'Laravel_Cheat_Sheet', 'DotNet_Security_Cheat_Sheet',
        'PHP_Configuration_Cheat_Sheet', 'Java_Security_Cheat_Sheet',
        'Pinning_Cheat_Sheet', 'HTTP_Headers_Cheat_Sheet',
        'Network_Segmentation_Cheat_Sheet', 'Database_Security_Cheat_Sheet'
    ];

    for (const sheet of criticalSheets) {
        try {
            const raw = await httpGet(
                `https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/cheatsheets/${sheet}.md`
            );
            if (!raw || raw.includes('404')) continue;

            // Extract first 2000 chars for content (summary)
            const title = sheet.replace(/_/g, ' ');
            const contentClean = raw
                .replace(/^---[\s\S]*?---/, '') // strip YAML frontmatter
                .replace(/!\[.*?\]\(.*?\)/g, '') // strip images
                .substring(0, 3000);

            entries.push({
                title: `[OWASP] ${title}`,
                content: contentClean,
                keywords: ['owasp', 'cheatsheet', 'security', ...title.toLowerCase().split(' ')].filter(Boolean),
                source: `OWASP Cheat Sheet Series - ${sheet}`,
                category: 'security-guide'
            });
            await sleep(200); // Be kind to GitHub
        } catch (e) {
            console.error(`OWASP sheet "${sheet}" failed`);
        }
    }
    return entries;
}

/**
 * 6. Semantic Scholar - Top Cybersecurity Papers
 */
async function ingestSemanticScholar(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const topics = [
        'buffer overflow exploitation techniques',
        'machine learning malware detection',
        'web application firewall bypass',
        'adversarial attacks neural networks',
        'blockchain smart contract vulnerabilities',
        'side channel attack CPU',
        'automated vulnerability discovery fuzzing',
        'binary exploitation return oriented programming',
        'network intrusion detection deep learning',
        'zero day vulnerability prediction',
        'ransomware analysis mitigation',
        'firmware reverse engineering IoT',
        'cloud security container escape',
        'cryptographic protocol analysis',
        'supply chain attack software'
    ];

    for (const topic of topics) {
        try {
            const raw = await httpGet(
                `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(topic)}&limit=10&fields=title,abstract,year,citationCount,url,openAccessPdf`
            );
            const data = parseJson(raw);
            if (!data?.data) continue;

            for (const paper of data.data) {
                if (!paper.title || !paper.abstract) continue;
                entries.push({
                    title: `[Paper] ${paper.title}`,
                    content: `Título: ${paper.title}\n` +
                        `Ano: ${paper.year || 'N/A'}\n` +
                        `Citações: ${paper.citationCount || 0}\n` +
                        `Abstract: ${paper.abstract}\n` +
                        `URL: ${paper.url || 'N/A'}\n` +
                        `PDF: ${paper.openAccessPdf?.url || 'N/A'}`,
                    keywords: ['paper', 'academic', 'research', ...topic.toLowerCase().split(' ')].filter(Boolean),
                    source: `Semantic Scholar - ${paper.url || topic}`,
                    category: 'academic-paper'
                });
            }
            await sleep(1000); // S2 rate limit
        } catch (e) {
            console.error(`S2 topic "${topic}" failed`);
        }
    }
    return entries;
}

/**
 * 7. GitHub Advisory Database (GHSA)
 */
async function ingestGHSA(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const ecosystems = ['npm', 'pip', 'go', 'maven', 'nuget', 'composer', 'rubygems', 'rust'];

    for (const eco of ecosystems) {
        try {
            const raw = await httpGet(
                `https://api.github.com/advisories?per_page=20&ecosystem=${eco}&severity=critical,high`,
                { 'Accept': 'application/vnd.github+json' }
            );
            const data = parseJson(raw);
            if (!Array.isArray(data)) continue;

            for (const adv of data) {
                entries.push({
                    title: `[GHSA] ${adv.ghsa_id}: ${adv.summary?.substring(0, 80) || 'N/A'}`,
                    content: `Advisory: ${adv.ghsa_id}\nCVE: ${adv.cve_id || 'N/A'}\n` +
                        `Severidade: ${adv.severity}\nEcossistema: ${eco}\n` +
                        `Descrição: ${adv.description?.substring(0, 1500) || adv.summary || 'N/A'}\n` +
                        `Pacotes: ${(adv.vulnerabilities || []).map((v: any) => v.package?.name).join(', ')}\n` +
                        `Referências: ${(adv.references || []).slice(0, 3).join(', ')}`,
                    keywords: ['ghsa', 'advisory', eco, adv.ghsa_id?.toLowerCase(), adv.cve_id?.toLowerCase(), adv.severity?.toLowerCase()].filter(Boolean),
                    source: `GitHub Advisory - ${adv.ghsa_id}`,
                    category: 'vulnerability-advisory'
                });
            }
            await sleep(500);
        } catch (e) {
            console.error(`GHSA ecosystem "${eco}" failed`);
        }
    }
    return entries;
}

/**
 * 8. OSV - Open Source Vulnerabilities (top packages)
 */
async function ingestOSV(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const packages = [
        { name: 'express', eco: 'npm' }, { name: 'lodash', eco: 'npm' }, { name: 'axios', eco: 'npm' },
        { name: 'next', eco: 'npm' }, { name: 'webpack', eco: 'npm' },
        { name: 'django', eco: 'PyPI' }, { name: 'flask', eco: 'PyPI' }, { name: 'requests', eco: 'PyPI' },
        { name: 'numpy', eco: 'PyPI' }, { name: 'tensorflow', eco: 'PyPI' },
        { name: 'spring-boot', eco: 'Maven' }, { name: 'log4j', eco: 'Maven' },
        { name: 'rails', eco: 'RubyGems' }, { name: 'laravel/framework', eco: 'Packagist' }
    ];

    for (const pkg of packages) {
        try {
            const body = JSON.stringify({ package: { name: pkg.name, ecosystem: pkg.eco } });
            const raw: string = await new Promise((resolve, reject) => {
                const req = https.request('https://api.osv.dev/v1/query', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
                    timeout: 15000
                }, (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => resolve(data));
                });
                req.on('error', reject);
                req.write(body);
                req.end();
            });

            const data = parseJson(raw);
            if (!data?.vulns) continue;

            for (const vuln of data.vulns.slice(0, 10)) {
                const summary = vuln.summary || vuln.details?.substring(0, 300) || 'N/A';
                entries.push({
                    title: `[OSV] ${vuln.id}: ${pkg.name} (${pkg.eco})`,
                    content: `ID: ${vuln.id}\nPacote: ${pkg.name} (${pkg.eco})\n` +
                        `Sumário: ${summary}\n` +
                        `Severidade: ${vuln.database_specific?.severity || 'N/A'}\n` +
                        `Aliases: ${(vuln.aliases || []).join(', ')}\n` +
                        `Detalhes: ${(vuln.details || '').substring(0, 1000)}`,
                    keywords: ['osv', 'vulnerability', pkg.name.toLowerCase(), pkg.eco.toLowerCase(), vuln.id?.toLowerCase()].filter(Boolean),
                    source: `OSV - ${vuln.id}`,
                    category: 'vulnerability-oss'
                });
            }
            await sleep(300);
        } catch (e) {
            console.error(`OSV package "${pkg.name}" failed`);
        }
    }
    return entries;
}

/**
 * 9. GTFOBins - Unix privilege escalation
 */
async function ingestGTFOBins(): Promise<KnowledgeEntry[]> {
    // Fetch the README which lists all binaries
    const raw = await httpGet('https://raw.githubusercontent.com/GTFOBins/GTFOBins.github.io/master/README.md');
    const entries: KnowledgeEntry[] = [];

    // Fetch specific well-known binaries
    const knownBins = [
        'bash', 'python', 'perl', 'ruby', 'php', 'vim', 'nano', 'less', 'more',
        'find', 'awk', 'sed', 'tar', 'zip', 'gzip', 'curl', 'wget', 'nmap',
        'nc', 'socat', 'ssh', 'scp', 'rsync', 'docker', 'strace', 'ltrace',
        'gdb', 'gcc', 'make', 'tmux', 'screen', 'env', 'xargs', 'expect',
        'ftp', 'mysql', 'psql', 'sqlite3', 'node', 'lua', 'tclsh'
    ];

    for (const bin of knownBins) {
        try {
            const content = await httpGet(
                `https://raw.githubusercontent.com/GTFOBins/GTFOBins.github.io/master/_gtfobins/${bin}.md`
            );
            if (!content || content.includes('404')) continue;

            entries.push({
                title: `[GTFOBins] ${bin}`,
                content: content.substring(0, 2000),
                keywords: ['gtfobins', 'privesc', 'unix', 'suid', 'sudo', bin.toLowerCase()],
                source: `GTFOBins - ${bin}`,
                category: 'offensive-privesc'
            });
            await sleep(200);
        } catch (e) { }
    }
    return entries;
}

/**
 * 10. ArXiv - Latest Security Research
 */
async function ingestArXiv(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const queries = [
        'cat:cs.CR+AND+all:vulnerability', // Cryptography & Security
        'cat:cs.CR+AND+all:exploitation',
        'cat:cs.CR+AND+all:malware+detection',
        'cat:cs.CR+AND+all:fuzzing',
        'cat:cs.CR+AND+all:reverse+engineering'
    ];

    for (const q of queries) {
        try {
            const raw = await httpGet(
                `http://export.arxiv.org/api/query?search_query=${q}&sortBy=submittedDate&sortOrder=descending&max_results=15`
            );

            // Simple XML parsing for Atom feed
            const entryMatches = raw.match(/<entry>([\s\S]*?)<\/entry>/g) || [];
            for (const entryXml of entryMatches) {
                const title = entryXml.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() || '';
                const summary = entryXml.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]?.trim() || '';
                const published = entryXml.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim() || '';
                const id = entryXml.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim() || '';
                const authors = (entryXml.match(/<name>([\s\S]*?)<\/name>/g) || [])
                    .map(a => a.replace(/<\/?name>/g, '').trim())
                    .join(', ');

                if (!title) continue;
                entries.push({
                    title: `[ArXiv] ${title.substring(0, 100)}`,
                    content: `Título: ${title}\n` +
                        `Autores: ${authors}\n` +
                        `Publicado: ${published}\n` +
                        `Abstract: ${summary.substring(0, 1500)}\n` +
                        `URL: ${id}`,
                    keywords: ['arxiv', 'paper', 'research', 'cs.cr', ...title.toLowerCase().split(/\s+/).slice(0, 5)].filter(Boolean),
                    source: `ArXiv - ${id}`,
                    category: 'academic-paper'
                });
            }
            await sleep(3000); // ArXiv: 1 req/3s recommended
        } catch (e) {
            console.error(`ArXiv query "${q}" failed`);
        }
    }
    return entries;
}

/**
 * 11. CWE Top 25 + Critical Weaknesses
 */
async function ingestCWETop(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];

    // Known CWE IDs from Top 25 2024 + critical extras
    const cweIds = [
        '79', '787', '89', '352', '22', '125', '78', '416', '862', '434',
        '94', '20', '77', '269', '918', '502', '190', '863', '476', '119',
        '798', '200', '522', '732', '611', '307', '285', '601', '284', '326'
    ];

    for (const id of cweIds) {
        try {
            // Use CWE REST API (limited but functional)
            const raw = await httpGet(`https://cweapi.mitre.org/api/v1/cwe/weakness/${id}`);
            const data = parseJson(raw);
            if (!data) continue;

            const weakness = data.Weakness || data;
            const name = weakness.Name || weakness['@Name'] || `CWE-${id}`;
            const desc = weakness.Description || weakness.Extended_Description || '';
            const consequences = weakness.Common_Consequences?.Consequence;
            let consequenceText = '';
            if (Array.isArray(consequences)) {
                consequenceText = consequences.map((c: any) =>
                    `${c.Scope}: ${c.Impact} (${c.Likelihood || 'N/A'})`
                ).join('\n');
            }

            entries.push({
                title: `[CWE] CWE-${id}: ${name}`,
                content: `CWE-${id}: ${name}\n` +
                    `Descrição: ${typeof desc === 'string' ? desc.substring(0, 1500) : JSON.stringify(desc).substring(0, 1500)}\n` +
                    `Consequências: ${consequenceText || 'N/A'}`,
                keywords: ['cwe', 'weakness', `cwe-${id}`, name.toLowerCase()].filter(Boolean),
                source: `MITRE CWE - CWE-${id}`,
                category: 'weakness'
            });
            await sleep(500);
        } catch (e) {
            console.error(`CWE-${id} failed`);
        }
    }
    return entries;
}

/**
 * 12. OpenAlex - Trending Papers in Computer Security
 */
async function ingestOpenAlex(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const searches = [
        'penetration testing automation',
        'zero day exploit detection',
        'large language model security',
        'AI agent vulnerability',
        'hardware security processor',
        'quantum cryptography post quantum'
    ];

    for (const search of searches) {
        try {
            const raw = await httpGet(
                `https://api.openalex.org/works?search=${encodeURIComponent(search)}&per_page=10&sort=cited_by_count:desc&mailto=openclaw@research.ai`
            );
            const data = parseJson(raw);
            if (!data?.results) continue;

            for (const work of data.results) {
                if (!work.title) continue;
                const abstract = work.abstract_inverted_index ?
                    reconstructAbstract(work.abstract_inverted_index) : '';

                entries.push({
                    title: `[OpenAlex] ${work.title.substring(0, 100)}`,
                    content: `Título: ${work.title}\n` +
                        `Ano: ${work.publication_year || 'N/A'}\n` +
                        `Citações: ${work.cited_by_count || 0}\n` +
                        `DOI: ${work.doi || 'N/A'}\n` +
                        `Abstract: ${abstract.substring(0, 1000)}\n` +
                        `Open Access: ${work.open_access?.oa_url || 'N/A'}`,
                    keywords: ['openalex', 'paper', 'academic', ...search.toLowerCase().split(' ')].filter(Boolean),
                    source: `OpenAlex - ${work.doi || work.id}`,
                    category: 'academic-paper'
                });
            }
            await sleep(500);
        } catch (e) {
            console.error(`OpenAlex "${search}" failed`);
        }
    }
    return entries;
}

function reconstructAbstract(invertedIndex: Record<string, number[]>): string {
    if (!invertedIndex) return '';
    const words: [number, string][] = [];
    for (const [word, positions] of Object.entries(invertedIndex)) {
        for (const pos of positions) {
            words.push([pos, word]);
        }
    }
    words.sort((a, b) => a[0] - b[0]);
    return words.map(w => w[1]).join(' ');
}

/**
 * 13. Abuse.ch - Malware & Threat Data
 */
async function ingestAbuseCH(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];

    // URLhaus recent URLs
    try {
        const raw: string = await new Promise((resolve, reject) => {
            const body = 'tag=malware';
            const req = https.request('https://urlhaus-api.abuse.ch/v1/urls/recent/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
                timeout: 15000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
            });
            req.on('error', reject);
            req.write(body);
            req.end();
        });
        const data = parseJson(raw);
        if (data?.urls) {
            for (const u of data.urls.slice(0, 50)) {
                entries.push({
                    title: `[URLhaus] ${u.threat || 'malware'}: ${u.url_status}`,
                    content: `URL: [REDACTED for safety]\n` +
                        `Threat: ${u.threat}\nStatus: ${u.url_status}\n` +
                        `Tags: ${(u.tags || []).join(', ')}\n` +
                        `Reporter: ${u.reporter}\nDate: ${u.date_added}`,
                    keywords: ['malware', 'urlhaus', 'threat', u.threat?.toLowerCase(), ...(u.tags || []).map((t: string) => t.toLowerCase())].filter(Boolean),
                    source: `abuse.ch URLhaus`,
                    category: 'threat-intel'
                });
            }
        }
    } catch (e) {
        console.error('URLhaus failed');
    }

    // MalwareBazaar recent samples
    try {
        const raw: string = await new Promise((resolve, reject) => {
            const body = 'query=get_recent&selector=100';
            const req = https.request('https://mb-api.abuse.ch/api/v1/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
                timeout: 15000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
            });
            req.on('error', reject);
            req.write(body);
            req.end();
        });
        const data = parseJson(raw);
        if (data?.data) {
            for (const sample of data.data.slice(0, 50)) {
                entries.push({
                    title: `[MalwareBazaar] ${sample.signature || 'unknown'} (${sample.file_type})`,
                    content: `SHA256: ${sample.sha256_hash}\n` +
                        `Tipo: ${sample.file_type}\nMIME: ${sample.mime_type || 'N/A'}\n` +
                        `Signature: ${sample.signature || 'N/A'}\n` +
                        `Tags: ${(sample.tags || []).join(', ')}\n` +
                        `Delivery: ${sample.delivery_method || 'N/A'}\n` +
                        `Reporter: ${sample.reporter}\nDate: ${sample.first_seen}`,
                    keywords: ['malware', 'bazaar', 'sample', sample.signature?.toLowerCase(), sample.file_type?.toLowerCase(), ...(sample.tags || []).map((t: string) => t.toLowerCase())].filter(Boolean),
                    source: `abuse.ch MalwareBazaar`,
                    category: 'malware-sample'
                });
            }
        }
    } catch (e) {
        console.error('MalwareBazaar failed');
    }

    return entries;
}

/**
 * 14. DBLP - Top Security Conference Papers
 */
async function ingestDBLP(): Promise<KnowledgeEntry[]> {
    const entries: KnowledgeEntry[] = [];
    const securityTopics = [
        'vulnerability+detection', 'exploit+development', 'malware+analysis',
        'binary+analysis', 'firmware+security', 'container+security'
    ];

    for (const topic of securityTopics) {
        try {
            const raw = await httpGet(
                `https://dblp.org/search/publ/api?q=${topic}&h=10&format=json`
            );
            const data = parseJson(raw);
            const hits = data?.result?.hits?.hit || [];

            for (const hit of hits) {
                const info = hit.info;
                if (!info) continue;
                const authors = Array.isArray(info.authors?.author) ?
                    info.authors.author.map((a: any) => typeof a === 'string' ? a : a.text).join(', ') :
                    (info.authors?.author?.text || info.authors?.author || 'N/A');

                entries.push({
                    title: `[DBLP] ${info.title?.substring(0, 100) || 'N/A'}`,
                    content: `Título: ${info.title}\nAutores: ${authors}\n` +
                        `Venue: ${info.venue || 'N/A'}\nAno: ${info.year || 'N/A'}\n` +
                        `Tipo: ${info.type || 'N/A'}\nURL: ${info.ee || info.url || 'N/A'}`,
                    keywords: ['dblp', 'paper', 'conference', ...topic.toLowerCase().split('+')].filter(Boolean),
                    source: `DBLP - ${info.url || info.ee || topic}`,
                    category: 'academic-paper'
                });
            }
            await sleep(500);
        } catch (e) {
            console.error(`DBLP "${topic}" failed`);
        }
    }
    return entries;
}

// ================================================================
// MAIN INGESTION ORCHESTRATOR
// ================================================================

interface SourceIngestor {
    name: string;
    fn: () => Promise<KnowledgeEntry[]>;
    priority: number;
}

const ALL_INGESTORS: SourceIngestor[] = [
    { name: 'CISA KEV (Active Exploits)', fn: ingestCISAKEV, priority: 1 },
    { name: 'MITRE CWE Top Weaknesses', fn: ingestCWETop, priority: 2 },
    { name: 'MITRE ATT&CK Enterprise', fn: ingestATTACK, priority: 3 },
    { name: 'MITRE D3FEND Defenses', fn: ingestD3FEND, priority: 4 },
    { name: 'OWASP Cheat Sheets', fn: ingestOWASPCheatSheets, priority: 5 },
    { name: 'NVD Recent CVEs', fn: ingestNVD, priority: 6 },
    { name: 'GitHub Advisories', fn: ingestGHSA, priority: 7 },
    { name: 'OSV Open Source Vulns', fn: ingestOSV, priority: 8 },
    { name: 'GTFOBins Privesc', fn: ingestGTFOBins, priority: 9 },
    { name: 'Semantic Scholar Papers', fn: ingestSemanticScholar, priority: 10 },
    { name: 'ArXiv Security Research', fn: ingestArXiv, priority: 11 },
    { name: 'OpenAlex Academic Papers', fn: ingestOpenAlex, priority: 12 },
    { name: 'Abuse.ch Threat Intel', fn: ingestAbuseCH, priority: 13 },
    { name: 'DBLP Conference Papers', fn: ingestDBLP, priority: 14 }
];

export async function runFullIngestion(
    supabase: SupabaseClient,
    progress: vscode.Progress<{ message?: string; increment?: number }>,
    token: vscode.CancellationToken
): Promise<{ total: number; ingested: number; errors: number; sources: IngestionProgress[] }> {

    const results: IngestionProgress[] = [];
    let totalIngested = 0;
    let totalErrors = 0;
    let totalEntries = 0;

    const increment = 100 / ALL_INGESTORS.length;

    for (const ingestor of ALL_INGESTORS) {
        if (token.isCancellationRequested) break;

        progress.report({ message: `Buscando: ${ingestor.name}...`, increment: 0 });

        const sourceResult: IngestionProgress = {
            source: ingestor.name,
            total: 0,
            ingested: 0,
            errors: 0
        };

        try {
            const entries = await ingestor.fn();
            sourceResult.total = entries.length;
            totalEntries += entries.length;

            progress.report({ message: `Ingerindo ${entries.length} entradas de ${ingestor.name}...` });

            // Batch insert
            const batchSize = 20;
            for (let i = 0; i < entries.length; i += batchSize) {
                if (token.isCancellationRequested) break;

                const batch = entries.slice(i, i + batchSize);
                const count = await supabase.bulkIngestKnowledge(batch);
                sourceResult.ingested += count;
                sourceResult.errors += batch.length - count;
            }
        } catch (e: any) {
            console.error(`Ingestor ${ingestor.name} failed:`, e);
            sourceResult.errors = sourceResult.total || 1;
        }

        totalIngested += sourceResult.ingested;
        totalErrors += sourceResult.errors;
        results.push(sourceResult);

        progress.report({ increment });
    }

    return {
        total: totalEntries,
        ingested: totalIngested,
        errors: totalErrors,
        sources: results
    };
}

export async function runSelectiveIngestion(
    supabase: SupabaseClient,
    sourceNames: string[],
    progress: vscode.Progress<{ message?: string; increment?: number }>,
    token: vscode.CancellationToken
): Promise<{ total: number; ingested: number; errors: number }> {

    const selected = ALL_INGESTORS.filter(i =>
        sourceNames.some(n => i.name.toLowerCase().includes(n.toLowerCase()))
    );

    let totalIngested = 0;
    let totalErrors = 0;
    let totalEntries = 0;

    const increment = 100 / (selected.length || 1);

    for (const ingestor of selected) {
        if (token.isCancellationRequested) break;

        progress.report({ message: `Buscando: ${ingestor.name}...` });

        try {
            const entries = await ingestor.fn();
            totalEntries += entries.length;

            const count = await supabase.bulkIngestKnowledge(entries);
            totalIngested += count;
            totalErrors += entries.length - count;
        } catch (e) {
            totalErrors++;
        }

        progress.report({ increment });
    }

    return { total: totalEntries, ingested: totalIngested, errors: totalErrors };
}

export function getAvailableSources(): string[] {
    return ALL_INGESTORS.map(i => i.name);
}
