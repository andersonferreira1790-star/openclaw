import * as https from 'https';
import * as http from 'http';

/**
 * Academic Knowledge Sources - Public & Free APIs
 * Each source is researched and verified as of 2026.
 * All sources are 100% free, public, and academic/educational.
 */

export interface AcademicSource {
    name: string;
    category: string;
    description: string;
    apiUrl: string;
    docsUrl: string;
    rateLimit: string;
    authRequired: boolean;
    dataFormat: string;
}

// ============================================================
// ALL SOURCES - 40+ FREE ACADEMIC & CYBERSECURITY DATABASES
// ============================================================

export const KNOWLEDGE_SOURCES: AcademicSource[] = [
    // ─── TIER 1: VULNERABILITY & EXPLOIT DATABASES ───────────
    {
        name: 'NIST NVD (National Vulnerability Database)',
        category: 'vulnerabilities',
        description: 'Banco de dados oficial do governo dos EUA com 250K+ CVEs, scoring CVSS, CPE, e referências. A fonte primária mundial para vulnerabilidades.',
        apiUrl: 'https://services.nvd.nist.gov/rest/json/cves/2.0',
        docsUrl: 'https://nvd.nist.gov/developers',
        rateLimit: '50 req/30s (sem key), 5 req/30s padrão',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'CVE Program (MITRE)',
        category: 'vulnerabilities',
        description: 'O dicionário oficial de vulnerabilidades com identificadores CVE únicos aceitos mundialmente.',
        apiUrl: 'https://cveawg.mitre.org/api/cve',
        docsUrl: 'https://www.cve.org/',
        rateLimit: 'Sem limite documentado',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'GitHub Advisory Database (GHSA)',
        category: 'vulnerabilities',
        description: '28K+ advisories revisados + 295K+ não revisados. Cobre npm, pip, Go, Maven, NuGet, Composer, RubyGems, Rust, Swift.',
        apiUrl: 'https://api.github.com/advisories',
        docsUrl: 'https://github.com/advisories',
        rateLimit: '60 req/hora (sem auth), 5000/hora (com token)',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'OSV (Open Source Vulnerabilities)',
        category: 'vulnerabilities',
        description: 'Banco de dados aberto da Google para vulnerabilidades em software open source. API query por pacote/versão.',
        apiUrl: 'https://api.osv.dev/v1/query',
        docsUrl: 'https://osv.dev/',
        rateLimit: 'Generoso, sem key necessária',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'Exploit-DB',
        category: 'exploits',
        description: 'Maior banco de exploits do mundo pela Offensive Security. 52K+ exploits, shellcodes, e papers. Fonte primária para POCs.',
        apiUrl: 'https://gitlab.com/exploit-database/exploitdb/-/raw/main/files_exploits.csv',
        docsUrl: 'https://www.exploit-db.com/',
        rateLimit: 'GitLab rate limits',
        authRequired: false,
        dataFormat: 'CSV + Git clone'
    },
    {
        name: 'VulDB',
        category: 'vulnerabilities',
        description: 'Base independente com 300K+ entradas, scoring CTI, exploit availability, e threat intelligence.',
        apiUrl: 'https://vuldb.com/?api',
        docsUrl: 'https://vuldb.com/?doc.api',
        rateLimit: '5 consultas/dia (free)',
        authRequired: false,
        dataFormat: 'JSON'
    },

    // ─── TIER 2: FRAMEWORKS DE ATAQUE & DEFESA ───────────────
    {
        name: 'MITRE ATT&CK',
        category: 'attack-frameworks',
        description: 'Framework #1 mundial de TTPs (Táticas, Técnicas e Procedimentos) adversários. Usado por todas as agências de inteligência.',
        apiUrl: 'https://raw.githubusercontent.com/mitre/cti/master/enterprise-attack/enterprise-attack.json',
        docsUrl: 'https://attack.mitre.org/',
        rateLimit: 'GitHub raw (ilimitado em prática)',
        authRequired: false,
        dataFormat: 'STIX 2.1 JSON'
    },
    {
        name: 'MITRE CWE (Common Weakness Enumeration)',
        category: 'attack-frameworks',
        description: '944 weaknesses catalogadas. Base para análise de código e classificação de vulnerabilidades. CWE Top 25 atualizado anualmente.',
        apiUrl: 'https://cwe.mitre.org/data/xml/cwec_latest.xml.zip',
        docsUrl: 'https://cwe.mitre.org/',
        rateLimit: 'Download direto + REST API',
        authRequired: false,
        dataFormat: 'XML / JSON REST API'
    },
    {
        name: 'MITRE CAPEC (Common Attack Pattern Enumeration)',
        category: 'attack-frameworks',
        description: '559 padrões de ataque documentados. Complementa CWE e ATT&CK. Essencial para threat modeling.',
        apiUrl: 'https://capec.mitre.org/data/xml/capec_latest.xml',
        docsUrl: 'https://capec.mitre.org/',
        rateLimit: 'Download direto',
        authRequired: false,
        dataFormat: 'XML'
    },
    {
        name: 'MITRE D3FEND',
        category: 'attack-frameworks',
        description: 'Framework de contramedidas defensivas mapeado ao ATT&CK. Cada defesa é vinculada às técnicas que mitiga.',
        apiUrl: 'https://d3fend.mitre.org/api/ontology/inference/d3fend-full-mappings.json',
        docsUrl: 'https://d3fend.mitre.org/',
        rateLimit: 'Ilimitado',
        authRequired: false,
        dataFormat: 'JSON-LD'
    },

    // ─── TIER 3: OWASP (COMPLETO) ──────────────────────────
    {
        name: 'OWASP Cheat Sheet Series',
        category: 'security-guides',
        description: '80+ cheat sheets de segurança aplicação. De SQL Injection a Zero Trust. A bíblia do dev seguro.',
        apiUrl: 'https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/Index.md',
        docsUrl: 'https://cheatsheetseries.owasp.org/',
        rateLimit: 'GitHub raw',
        authRequired: false,
        dataFormat: 'Markdown (GitHub repo)'
    },
    {
        name: 'OWASP Web Security Testing Guide (WSTG)',
        category: 'security-guides',
        description: 'Guia de pentesting web mais completo do mundo. 91 cenários de teste categorizados. Padrão da indústria.',
        apiUrl: 'https://github.com/OWASP/wstg',
        docsUrl: 'https://owasp.org/www-project-web-security-testing-guide/',
        rateLimit: 'GitHub clone',
        authRequired: false,
        dataFormat: 'Markdown (GitHub repo)'
    },
    {
        name: 'OWASP Top 10 (2025)',
        category: 'security-guides',
        description: 'As 10 vulnerabilidades web mais críticas do momento. Referência obrigatória para qualquer dev.',
        apiUrl: 'https://github.com/OWASP/Top10',
        docsUrl: 'https://owasp.org/Top10/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Markdown'
    },
    {
        name: 'OWASP ASVS (Application Security Verification Standard)',
        category: 'security-guides',
        description: 'Standard de verificação de segurança com 286 requisitos em 3 níveis. Framework de compliance.',
        apiUrl: 'https://github.com/OWASP/ASVS',
        docsUrl: 'https://owasp.org/www-project-application-security-verification-standard/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Markdown + CSV'
    },

    // ─── TIER 4: INTELLIGENCE & THREAT DATA ─────────────────
    {
        name: 'CISA KEV (Known Exploited Vulnerabilities)',
        category: 'threat-intel',
        description: 'Vulnerabilidades CONFIRMADAS como exploradas ativamente. Atualizado constantemente pela CISA do governo EUA.',
        apiUrl: 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
        docsUrl: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
        rateLimit: 'Ilimitado (JSON estático)',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'AlienVault OTX (Open Threat Exchange)',
        category: 'threat-intel',
        description: 'Maior plataforma open source de threat intelligence. Pulses com IOCs, malware hashes, IPs maliciosos.',
        apiUrl: 'https://otx.alienvault.com/api/v1/pulses/subscribed',
        docsUrl: 'https://otx.alienvault.com/api',
        rateLimit: '10K req/hora (free account)',
        authRequired: true,
        dataFormat: 'JSON'
    },
    {
        name: 'Abuse.ch (URLhaus + MalwareBazaar + ThreatFox)',
        category: 'threat-intel',
        description: 'Feeds de malware, URLs maliciosas e IOCs mantidos pela comunidade suíça. Dados em tempo real.',
        apiUrl: 'https://urlhaus-api.abuse.ch/v1/',
        docsUrl: 'https://urlhaus-api.abuse.ch/',
        rateLimit: 'Generoso, sem key',
        authRequired: false,
        dataFormat: 'JSON'
    },

    // ─── TIER 5: ACADEMIC PAPERS & RESEARCH ─────────────────
    {
        name: 'Semantic Scholar API',
        category: 'academic',
        description: '214M papers, 2.49B citations, 79M autores. A melhor API acadêmica do mundo. Free & open pela Allen AI.',
        apiUrl: 'https://api.semanticscholar.org/graph/v1/paper/search',
        docsUrl: 'https://api.semanticscholar.org/api-docs/',
        rateLimit: '1000 req/s (sem key), 1 req/s (com key)',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'ArXiv API',
        category: 'academic',
        description: '2.4M+ papers open access. Maior repositório de preprints em CS, Math, Physics. Pesquisas de ponta aqui primeiro.',
        apiUrl: 'http://export.arxiv.org/api/query',
        docsUrl: 'https://info.arxiv.org/help/api/index.html',
        rateLimit: '1 req/3s recomendado',
        authRequired: false,
        dataFormat: 'Atom XML'
    },
    {
        name: 'DBLP (Computer Science Bibliography)',
        category: 'academic',
        description: '6.5M+ publicações em CS. Todas as conferências top: IEEE S&P, USENIX Security, CCS, NDSS.',
        apiUrl: 'https://dblp.org/search/publ/api',
        docsUrl: 'https://dblp.org/faq/How+to+use+the+dblp+search+API.html',
        rateLimit: 'Generoso',
        authRequired: false,
        dataFormat: 'JSON/XML'
    },
    {
        name: 'PubMed / PMC (NCBI)',
        category: 'academic',
        description: '36M+ citações biomédicas. Relevante para bioinformática, computational biology, e análise forense.',
        apiUrl: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi',
        docsUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK25501/',
        rateLimit: '3 req/s (sem key), 10 req/s (com key)',
        authRequired: false,
        dataFormat: 'XML/JSON'
    },
    {
        name: 'CORE (Open Access Research)',
        category: 'academic',
        description: '300M+ metadata, 40M+ full-text open access papers. Agrega repositórios de universidades do mundo todo.',
        apiUrl: 'https://api.core.ac.uk/v3/search/works',
        docsUrl: 'https://core.ac.uk/documentation/api',
        rateLimit: '10 req/s (free key)',
        authRequired: true,
        dataFormat: 'JSON'
    },
    {
        name: 'OpenAlex',
        category: 'academic',
        description: '250M+ works acadêmicos. Substituiu o Microsoft Academic. 100% free e open source. A API mais aberta.',
        apiUrl: 'https://api.openalex.org/works',
        docsUrl: 'https://docs.openalex.org/',
        rateLimit: '100K req/dia (com email), 10 req/s',
        authRequired: false,
        dataFormat: 'JSON'
    },

    // ─── TIER 6: HACKING KNOWLEDGE REPOSITORIES ─────────────
    {
        name: 'PayloadsAllTheThings',
        category: 'offensive-security',
        description: 'Repositório com payloads e bypasses para TUDO: SQLi, XSS, SSRF, XXE, RCE, LFI, SSTI, e mais. 60K+ stars.',
        apiUrl: 'https://github.com/swisskyrepo/PayloadsAllTheThings',
        docsUrl: 'https://swisskyrepo.github.io/PayloadsAllTheThings/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Markdown (GitHub repo)'
    },
    {
        name: 'HackTricks',
        category: 'offensive-security',
        description: 'Wiki de hacking mais completa. Pentesting, privesc, pivoting, AD, cloud, mobile. Escrita por Carlos Polop.',
        apiUrl: 'https://github.com/HackTricks-wiki/hacktricks',
        docsUrl: 'https://book.hacktricks.wiki/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Markdown (GitBook)'
    },
    {
        name: 'GTFOBins',
        category: 'offensive-security',
        description: 'Unix binaries que podem ser explorados para bypass de segurança. Essencial para privilege escalation.',
        apiUrl: 'https://github.com/GTFOBins/GTFOBins.github.io',
        docsUrl: 'https://gtfobins.github.io/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'YAML + Markdown'
    },
    {
        name: 'LOLBAS (Living Off The Land)',
        category: 'offensive-security',
        description: 'Binários e scripts nativos do Windows que podem ser abusados. Técnicas de evasão sem malware.',
        apiUrl: 'https://github.com/LOLBAS-Project/LOLBAS',
        docsUrl: 'https://lolbas-project.github.io/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'YAML'
    },
    {
        name: 'SecLists',
        category: 'offensive-security',
        description: 'A maior coleção de wordlists de segurança. Fuzzing, bruteforce, credenciais, payloads. 58K+ stars.',
        apiUrl: 'https://github.com/danielmiessler/SecLists',
        docsUrl: 'https://github.com/danielmiessler/SecLists',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Text files'
    },
    {
        name: 'Awesome Pentest',
        category: 'offensive-security',
        description: 'Curadoria monumental de ferramentas de pentest. 25K+ stars. Atualizado constantemente.',
        apiUrl: 'https://github.com/enaqx/awesome-pentest',
        docsUrl: 'https://github.com/enaqx/awesome-pentest',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'Markdown'
    },

    // ─── TIER 7: MALWARE & REVERSE ENGINEERING ──────────────
    {
        name: 'MalwareBazaar',
        category: 'malware-analysis',
        description: 'Repositório de samples de malware pela abuse.ch. Download de samples, YARA rules, assinaturas.',
        apiUrl: 'https://mb-api.abuse.ch/api/v1/',
        docsUrl: 'https://bazaar.abuse.ch/api/',
        rateLimit: 'Generoso, sem key',
        authRequired: false,
        dataFormat: 'JSON'
    },
    {
        name: 'VirusTotal API v3',
        category: 'malware-analysis',
        description: 'Análise de arquivos, URLs, domínios e IPs. 70+ engines de antivírus. Free tier disponível.',
        apiUrl: 'https://www.virustotal.com/api/v3/',
        docsUrl: 'https://docs.virustotal.com/',
        rateLimit: '4 lookups/min, 500/dia (free)',
        authRequired: true,
        dataFormat: 'JSON'
    },
    {
        name: 'YARA Rules Repository',
        category: 'malware-analysis',
        description: 'Coleção community-driven de regras YARA para detecção de malware. Padrões de identificação de ameaças.',
        apiUrl: 'https://github.com/Yara-Rules/rules',
        docsUrl: 'https://yara.readthedocs.io/',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'YARA rules'
    },

    // ─── TIER 8: NETWORK & INFRASTRUCTURE ───────────────────
    {
        name: 'Shodan (Free Tier)',
        category: 'reconnaissance',
        description: 'Motor de busca de dispositivos IoT e servidores. Fingerprinting de serviços, banners, certificados.',
        apiUrl: 'https://api.shodan.io',
        docsUrl: 'https://developer.shodan.io/',
        rateLimit: '1 req/s (free), limitado',
        authRequired: true,
        dataFormat: 'JSON'
    },
    {
        name: 'Censys (Free Tier)',
        category: 'reconnaissance',
        description: 'Scans de toda internet. Certificados TLS, serviços, hosts. Dados acadêmicos da U. Michigan.',
        apiUrl: 'https://search.censys.io/api',
        docsUrl: 'https://search.censys.io/api/docs',
        rateLimit: '250 resultados/query (free)',
        authRequired: true,
        dataFormat: 'JSON'
    },
    {
        name: 'CRT.sh (Certificate Transparency)',
        category: 'reconnaissance',
        description: 'Logs de Certificate Transparency. Descoberta de subdomínios via certificados TLS.',
        apiUrl: 'https://crt.sh/?output=json&q=',
        docsUrl: 'https://crt.sh/',
        rateLimit: 'Sem limite explícito',
        authRequired: false,
        dataFormat: 'JSON'
    },

    // ─── TIER 9: COMPLIANCE & STANDARDS ─────────────────────
    {
        name: 'CIS Benchmarks',
        category: 'compliance',
        description: 'Guias de hardening para OS, cloud, databases, containers. Padrão de segurança de configuração.',
        apiUrl: 'https://www.cisecurity.org/cis-benchmarks',
        docsUrl: 'https://www.cisecurity.org/',
        rateLimit: 'Download manual (free registration)',
        authRequired: true,
        dataFormat: 'PDF'
    },
    {
        name: 'NIST Cybersecurity Framework (CSF)',
        category: 'compliance',
        description: 'Framework de gestão de risco cibernético do governo EUA. Identify, Protect, Detect, Respond, Recover.',
        apiUrl: 'https://csrc.nist.gov/projects/cybersecurity-framework',
        docsUrl: 'https://www.nist.gov/cyberframework',
        rateLimit: 'Documentação estática',
        authRequired: false,
        dataFormat: 'PDF/JSON'
    },

    // ─── TIER 10: BUG BOUNTY & REAL REPORTS ─────────────────
    {
        name: 'Google Project Zero',
        category: 'research',
        description: 'Pesquisa de elite em 0-days. Relatórios detalhados das vulnerabilidades mais críticas descobertas.',
        apiUrl: 'https://github.com/googleprojectzero',
        docsUrl: 'https://googleprojectzero.blogspot.com/',
        rateLimit: 'Blog + GitHub',
        authRequired: false,
        dataFormat: 'Blog posts + Code'
    },
    {
        name: 'SANS Reading Room',
        category: 'research',
        description: '4000+ white papers de segurança. Pesquisas aplicadas de praticantes da indústria.',
        apiUrl: 'https://www.sans.org/white-papers/',
        docsUrl: 'https://www.sans.org/reading-room/',
        rateLimit: 'Web scraping',
        authRequired: false,
        dataFormat: 'PDF'
    },
    {
        name: 'Public Pentesting Reports',
        category: 'research',
        description: 'Coleção curada de relatórios reais de pentesting publicados por consultorias de segurança.',
        apiUrl: 'https://github.com/juliocesarfort/public-pentesting-reports',
        docsUrl: 'https://github.com/juliocesarfort/public-pentesting-reports',
        rateLimit: 'GitHub',
        authRequired: false,
        dataFormat: 'PDF collection'
    },
    {
        name: 'Phrack Magazine',
        category: 'research',
        description: 'A zine hacker mais antiga e respeitada do mundo. Desde 1985. Técnicas avançadas de exploração.',
        apiUrl: 'http://www.phrack.org/',
        docsUrl: 'http://www.phrack.org/',
        rateLimit: 'Sem limite',
        authRequired: false,
        dataFormat: 'Text'
    }
];

/**
 * Fetch data from a public API with proper error handling
 */
export async function fetchFromSource(
    url: string,
    params?: Record<string, string>
): Promise<any> {
    let fullUrl = url;
    if (params) {
        const qs = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
        fullUrl += (url.includes('?') ? '&' : '?') + qs;
    }

    return new Promise((resolve, reject) => {
        const parsedUrl = new URL(fullUrl);
        const reqModule = parsedUrl.protocol === 'https:' ? https : http;

        reqModule.get(fullUrl, {
            headers: {
                'User-Agent': 'OpenClaw-Agent/1.0 (academic research)',
                'Accept': 'application/json'
            },
            timeout: 30000
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch {
                    resolve(data);
                }
            });
        }).on('error', reject);
    });
}

/**
 * Search NVD for CVEs
 */
export async function searchNVD(keyword: string, resultsPerPage: number = 10): Promise<any> {
    return fetchFromSource('https://services.nvd.nist.gov/rest/json/cves/2.0', {
        keywordSearch: keyword,
        resultsPerPage: String(resultsPerPage)
    });
}

/**
 * Search Semantic Scholar for papers
 */
export async function searchSemanticScholar(query: string, limit: number = 10): Promise<any> {
    return fetchFromSource('https://api.semanticscholar.org/graph/v1/paper/search', {
        query: query,
        limit: String(limit),
        fields: 'title,abstract,year,citationCount,url,openAccessPdf'
    });
}

/**
 * Search ArXiv for papers
 */
export async function searchArXiv(query: string, maxResults: number = 10): Promise<string> {
    return fetchFromSource(`http://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&max_results=${maxResults}`);
}

/**
 * Search OpenAlex for works
 */
export async function searchOpenAlex(query: string, perPage: number = 10): Promise<any> {
    return fetchFromSource('https://api.openalex.org/works', {
        'search': query,
        'per_page': String(perPage),
        'mailto': 'openclaw@academic.research'
    });
}

/**
 * Get CISA Known Exploited Vulnerabilities
 */
export async function getCISAKEV(): Promise<any> {
    return fetchFromSource('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
}

/**
 * Search GitHub Advisories
 */
export async function searchGHSA(keyword: string): Promise<any> {
    return fetchFromSource(`https://api.github.com/advisories?per_page=10&keyword=${encodeURIComponent(keyword)}`);
}

/**
 * Query OSV (Open Source Vulnerabilities)
 */
export async function queryOSV(packageName: string, ecosystem: string): Promise<any> {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({ package: { name: packageName, ecosystem } });
        const req = https.request('https://api.osv.dev/v1/query', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            },
            timeout: 15000
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } catch { resolve(data); }
            });
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

/**
 * Search URLhaus for malicious URLs
 */
export async function searchURLhaus(query: string): Promise<any> {
    return new Promise((resolve, reject) => {
        const body = `url=${encodeURIComponent(query)}`;
        const req = https.request('https://urlhaus-api.abuse.ch/v1/url/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body)
            },
            timeout: 15000
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } catch { resolve(data); }
            });
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

/**
 * Get Certificate Transparency logs for a domain
 */
export async function searchCRT(domain: string): Promise<any> {
    return fetchFromSource(`https://crt.sh/?output=json&q=${encodeURIComponent(domain)}`);
}
