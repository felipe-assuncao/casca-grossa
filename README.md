# Casca Grossa

Desafio de hábitos entre amigos: cada pessoa marca o que cumpriu, prova com foto tirada na hora e disputa pontos com o grupo. Quem termina o desafio em último paga a prenda.

**No ar:** [casca-grossa-one.vercel.app](https://casca-grossa-one.vercel.app) · em uso por um grupo real de amigos

<p>
  <img src="docs/telas/hoje.png" width="19%" alt="Tela Hoje: lista de hábitos do dia">
  <img src="docs/telas/feed.png" width="19%" alt="Feed do grupo com vídeo do dia e registros">
  <img src="docs/telas/ranking.png" width="19%" alt="Ranking de pontos do desafio">
  <img src="docs/telas/perfil.png" width="19%" alt="Perfil com a jornada e as medalhas">
  <img src="docs/telas/habito.png" width="19%" alt="Calendário de um hábito de um amigo">
</p>

<sub>Dados fictícios, gerados por `npm run demo`.</sub>

## O que faz

- Hábitos de **fazer** (com ou sem foto) e de **evitar**, com frequência diária, por dias da semana ou "X vezes por semana".
- Câmera dentro do app. O grupo decide se aceita foto da galeria.
- Feed com reações e comentários, e ranking por semana, mês e desafio.
- Perfil de cada amigo com a sequência e o calendário de cada hábito, só do que a pessoa deixa ver.
- Vídeo do fim do dia, de até 30 segundos, que some depois de 7 dias.
- Privacidade por hábito: público, só a sequência ou só eu.
- Lembrete diário por notificação, que só chega se ainda faltar algo.
- Instalável no celular (PWA), tema claro e escuro.

## Como funciona

```mermaid
flowchart LR
  A["App estático<br/>Next.js + React"] -->|chave pública + login| B["Supabase API"]
  B --> C[("Postgres<br/>regras + RLS")]
  B --> D[("Fotos e vídeos<br/>privados")]
  E["pg_cron, a cada 5 min"] --> F["Edge Function"]
  F --> C
  F -->|limpa arquivos vencidos| D
  F -->|aviso sem conteúdo| G["Web Push"]
```

O site é só HTML, CSS e JavaScript estáticos. **Nenhuma regra depende do navegador**: horário, prazo, pontos, sequências e permissões são funções do Postgres, com o relógio do servidor. Mexer no JavaScript da página não dá ponto a ninguém.

Decisões que valem uma olhada:

| Decisão | Por quê |
| --- | --- |
| Regras em funções SQL, tabelas sem escrita direta | Uma só fonte de verdade, testável sem interface |
| Foto precisa ter chegado ao servidor há menos de 15 minutos e nunca ter sido usada | Dificulta reaproveitar foto antiga |
| Funções internas recebem o "agora" como parâmetro | Dá para testar meia-noite, semana virada e prazo sem esperar |
| Lembrete enviado sem conteúdo | Nenhum nome de hábito passa pelos servidores do Google ou da Apple |
| Site estático | Hospedagem simples e menos superfície de ataque |

## Segurança

Revisão guiada pelo OWASP ASVS e pela lista de produção do Supabase.

- **RLS em todas as tabelas** e nenhuma função aberta a quem não entrou.
- **Pre-hijacking de conta bloqueado:** se alguém criar uma conta com o e-mail de outra pessoa, a senha e as sessões antigas caem quando a dona entra com o Google ([artigo](https://arxiv.org/abs/2205.10174)).
- **CSP com hash por página**, sem `unsafe-inline` para scripts, gerada no build ([`scripts/csp.mjs`](scripts/csp.mjs)).
- **Arquivos privados**, com links assinados que vencem em 1 hora. Regravar a foto no aparelho remove a localização embutida.
- **Limites contra abuso** em envios, comentários, hábitos e tamanho do grupo.

Os testes em [`tests/security.test.mjs`](tests/security.test.mjs) tentam cada um desses ataques contra um banco de verdade.

## Tecnologias

TypeScript, React 19, Next.js 16 (exportação estática), Tailwind CSS 4, SWR, Supabase (Postgres, Auth, Storage, Edge Functions), Web Push com VAPID, Vercel.

## Rodar no computador

Precisa de Node 24 e do Docker aberto.

```bash
npm install
npm run db:start       # Supabase local
cp .env.example .env.local   # preencha com os valores de: npx supabase status
npm run demo           # opcional: grupo fictício com histórico
npm run dev            # http://localhost:3100
```

```bash
npm test               # regras, privacidade e segurança, no banco local
npm run lint
npm run build && npm run preview   # versão final, com os cabeçalhos de produção
```

## Estrutura

```
src/app/              telas
src/components/       câmera, vídeo, janelas e peças comuns
src/lib/              acesso ao Supabase, formatos e modelos de hábito
supabase/migrations/  tabelas, regras e permissões
supabase/functions/   rotina de lembretes e limpeza
tests/                testes das regras, da privacidade e da segurança
```

Publicação, backup e manutenção: [docs/operacao.md](docs/operacao.md).

---

Feito por [Felipe Assunção](https://github.com/felipe-assuncao), estudante de Tecnologia da Informação no IMD/UFRN.
