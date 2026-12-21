export type ToolCategory = 'akun' | 'repositori' | 'kode' | 'issue' | 'pr';

export interface McpToolParameter {
  type: 'string' | 'number' | 'boolean' | 'array';
  description: string;
  enum?: string[];
  default?: string | number | boolean;
  items?: { type: 'string' };
  minimum?: number;
  maximum?: number;
}

export interface McpToolDefinition {
  name: string;
  category: ToolCategory;
  categoryLabel: string;
  title: string;
  description: string;
  access: 'Baca' | 'Tulis';
  inputSchema: {
    type: 'object';
    properties: Record<string, McpToolParameter>;
    required?: string[];
    additionalProperties: false;
  };
  sampleArgs: Record<string, unknown>;
}

export const MCP_SERVER_INFO = {
  name: 'github-mcp-vercel',
  version: '1.0.0',
  protocolVersion: '2025-03-26',
} as const;

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_authenticated_user',
    category: 'akun',
    categoryLabel: 'Akun',
    title: 'Profil Akun GitHub',
    description:
      'Mengambil informasi profil pemilik GITHUB_TOKEN beserta jumlah repositori dan sisa kuota rate limit API.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    sampleArgs: {},
  },
  {
    name: 'list_repositories',
    category: 'repositori',
    categoryLabel: 'Repositori',
    title: 'Daftar Repositori',
    description:
      'Menampilkan daftar repositori yang dapat diakses oleh token GitHub, lengkap dengan filter visibilitas dan pengurutan.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        visibility: {
          type: 'string',
          description: 'Filter visibilitas repositori.',
          enum: ['all', 'public', 'private'],
          default: 'all',
        },
        sort: {
          type: 'string',
          description: 'Kriteria pengurutan daftar repositori.',
          enum: ['updated', 'created', 'pushed', 'full_name'],
          default: 'updated',
        },
        per_page: {
          type: 'number',
          description: 'Jumlah maksimal hasil (1-50).',
          default: 20,
          minimum: 1,
          maximum: 50,
        },
      },
      additionalProperties: false,
    },
    sampleArgs: {
      visibility: 'all',
      sort: 'updated',
      per_page: 10,
    },
  },
  {
    name: 'get_repository',
    category: 'repositori',
    categoryLabel: 'Repositori',
    title: 'Detail Repositori',
    description:
      'Mengambil metadata lengkap satu repositori seperti default branch, bahasa utama, stars, dan status visibilitas.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Nama pemilik atau organisasi GitHub.',
        },
        repo: {
          type: 'string',
          description: 'Nama repositori GitHub.',
        },
      },
      required: ['owner', 'repo'],
      additionalProperties: false,
    },
    sampleArgs: {
      owner: 'vercel',
      repo: 'next.js',
    },
  },
  {
    name: 'search_repositories',
    category: 'repositori',
    categoryLabel: 'Repositori',
    title: 'Cari Repositori',
    description:
      'Mencari repositori di GitHub berdasarkan kata kunci, bahasa pemrograman, atau nama pemilik.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Kata kunci pencarian GitHub (misal: "nextjs mcp").',
        },
        per_page: {
          type: 'number',
          description: 'Jumlah maksimal hasil (1-30).',
          default: 10,
          minimum: 1,
          maximum: 30,
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    sampleArgs: {
      query: 'modelcontextprotocol stars:>100',
      per_page: 5,
    },
  },
  {
    name: 'get_file_contents',
    category: 'kode',
    categoryLabel: 'Kode',
    title: 'Baca File / Direktori',
    description:
      'Membaca isi file teks (otomatis didekode dari Base64) atau daftar item dalam folder di sebuah repositori.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Nama pemilik atau organisasi GitHub.',
        },
        repo: {
          type: 'string',
          description: 'Nama repositori GitHub.',
        },
        path: {
          type: 'string',
          description: 'Path relatif file atau folder (kosongkan untuk root).',
          default: '',
        },
        ref: {
          type: 'string',
          description: 'Opsional nama branch, tag, atau commit SHA.',
        },
      },
      required: ['owner', 'repo'],
      additionalProperties: false,
    },
    sampleArgs: {
      owner: 'vercel',
      repo: 'next.js',
      path: 'package.json',
    },
  },
  {
    name: 'list_issues',
    category: 'issue',
    categoryLabel: 'Issue',
    title: 'Daftar Issue',
    description:
      'Menampilkan daftar issue (tidak termasuk pull request) dari sebuah repositori berdasarkan status.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Nama pemilik atau organisasi GitHub.',
        },
        repo: {
          type: 'string',
          description: 'Nama repositori GitHub.',
        },
        state: {
          type: 'string',
          description: 'Status issue yang ingin ditampilkan.',
          enum: ['open', 'closed', 'all'],
          default: 'open',
        },
        per_page: {
          type: 'number',
          description: 'Jumlah maksimal hasil (1-50).',
          default: 20,
          minimum: 1,
          maximum: 50,
        },
      },
      required: ['owner', 'repo'],
      additionalProperties: false,
    },
    sampleArgs: {
      owner: 'vercel',
      repo: 'next.js',
      state: 'open',
      per_page: 5,
    },
  },
  {
    name: 'create_issue',
    category: 'issue',
    categoryLabel: 'Issue',
    title: 'Buat Issue Baru',
    description:
      'Membuat issue baru pada repositori yang diizinkan menggunakan token GitHub dengan izin write pada issues.',
    access: 'Tulis',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Nama pemilik atau organisasi GitHub.',
        },
        repo: {
          type: 'string',
          description: 'Nama repositori GitHub.',
        },
        title: {
          type: 'string',
          description: 'Judul issue baru.',
        },
        body: {
          type: 'string',
          description: 'Deskripsi lengkap issue (mendukung Markdown).',
        },
        labels: {
          type: 'array',
          description: 'Daftar label opsional.',
          items: { type: 'string' },
        },
      },
      required: ['owner', 'repo', 'title'],
      additionalProperties: false,
    },
    sampleArgs: {
      owner: 'nama-user',
      repo: 'nama-repo',
      title: 'Contoh issue dari MCP',
      body: 'Issue dibuat melalui server MCP GitHub di Vercel.',
      labels: ['mcp'],
    },
  },
  {
    name: 'list_pull_requests',
    category: 'pr',
    categoryLabel: 'Pull Request',
    title: 'Daftar Pull Request',
    description:
      'Menampilkan daftar pull request beserta branch asal, tujuan, dan status merge pada repositori.',
    access: 'Baca',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Nama pemilik atau organisasi GitHub.',
        },
        repo: {
          type: 'string',
          description: 'Nama repositori GitHub.',
        },
        state: {
          type: 'string',
          description: 'Status pull request.',
          enum: ['open', 'closed', 'all'],
          default: 'open',
        },
        per_page: {
          type: 'number',
          description: 'Jumlah maksimal hasil (1-50).',
          default: 20,
          minimum: 1,
          maximum: 50,
        },
      },
      required: ['owner', 'repo'],
      additionalProperties: false,
    },
    sampleArgs: {
      owner: 'vercel',
      repo: 'next.js',
      state: 'open',
      per_page: 5,
    },
  },
];

export const MCP_TOOLS_BY_NAME = new Map(
  MCP_TOOLS.map((tool) => [tool.name, tool])
);

export const TOOL_CATEGORIES: Array<{ id: 'semua' | ToolCategory; label: string }> = [
  { id: 'semua', label: 'Semua' },
  { id: 'akun', label: 'Akun' },
  { id: 'repositori', label: 'Repositori' },
  { id: 'kode', label: 'Kode' },
  { id: 'issue', label: 'Issue' },
  { id: 'pr', label: 'Pull Request' },
];

export function toProtocolToolList() {
  return MCP_TOOLS.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }));
}
