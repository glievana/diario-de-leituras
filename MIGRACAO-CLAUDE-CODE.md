# Diário de Leituras: migração para o Claude Code

Documento de passagem: tudo o que o Claude Code precisa para continuar o app sem depender da conversa onde ele nasceu.
Estado em 10/12/2026.

---

## 1. O que é

Reading journal (planner literário) pessoal da **Adna**, instalável no iPhone como app (PWA).
Estética copiada de um PDF de referência ("LIVROS 2023"): papel creme, terracota, areia e coral, papel quadriculado, girassóis ilustrados de fundo.

Funções:
- **Estante (book tracker):** lombadas na cor de cada capa, meta anual e retrospectiva do ano (livros, páginas, média de estrelas, gênero do ano, favorito, leitura mais rápida, maior livro).
- **Meses:** mural de capas por mês e índice com estrelas.
- **Página do livro:** capa, título na cor da capa, início, conclusão, dias de leitura calculados, páginas, formato, gênero, tropes, resumo, experiência, citações e fotos em formatos (coração, círculo, arco, polaroid, retângulo).
- **Fluxo de leitura:** "Comecei a ler" (status `lendo`), depois anotar experiência, citações e fotos aos poucos, depois "Terminei este livro!" (data de conclusão e estrelas).
- **Desafios** (por ano): bingo literário 5×5 editável, desafio do alfabeto, melhores leituras do ano (1 por mês) e batalha de livros (chaveamento até o ganhador).
- **Regra importante:** nada é marcado automaticamente nos desafios. A página do livro mostra *sugestões* (bingo, letra, melhor do mês) e ela toca para aceitar.
- **Fotos:** coleção das fotos de todos os livros.
- **Conta e backup:** login por e-mail e senha, backup em JSON (com fotos), importar backup e sair.

## 2. Onde está cada coisa

| Item | Valor |
|---|---|
| Site publicado | https://glievana.github.io/diario-de-leituras/ |
| Repositório | github.com/glievana/diario-de-leituras (público, branch `main`, GitHub Pages servindo a raiz) |
| Supabase | projeto `diario-leituras`, organização `lmtech`, plano Free, ref `snapzkmlwbyerzqjdgkt` |
| URL do Supabase | https://snapzkmlwbyerzqjdgkt.supabase.co |
| Chave pública (publishable) | está em `config.js` (pode ficar no código: o acesso é protegido por RLS) |
| Chave secreta (`sb_secret_…`) | **nunca** colocar no repositório nem no front-end |
| App antigo (artifact do Claude) | claude.ai/artifact/ULXU2PoHvDfRZ6z4uNGXFs, em **outra conta do Claude** (os livros cadastrados lá ainda não foram trazidos) |

## 3. Arquitetura

Sem build, sem framework: um site estático.

```
index.html            app inteiro: HTML + CSS + JS (vanilla), ~105 KB
config.js             window.DIARIO_CONFIG = { supabaseUrl, supabaseKey, googleBooksKey }
supabase.js           @supabase/supabase-js 2.45.4, build UMD (cópia local, não CDN)
sw.js                 service worker: cache do app, das fotos e das capas
manifest.webmanifest  nome "Leituras", standalone, ícones
icons/                apple-touch-icon.png (180), icon-192, icon-512, icon-maskable-512
supabase.sql          schema completo (tabelas, RLS, bucket, função ping)
README.md
```

Dentro do `index.html`, o JS fica num único bloco `<script>{ … }</script>` no fim do `<body>`. Seções marcadas com comentários:
`/* armazenamento (Supabase) */`, `/* imagens */`, `/* busca do livro … */`, `/* ler o nome do livro pela foto da capa … */`, `/* backup */`, `/* telas */`, `/* folha inferior */`, `/* formulários */`, `/* cliques */`, `/* início */`.

Padrões do código:
- Estado global `st` = `{view, year, month, book, ch, bingoEdit}`. `render()` redesenha `#app` inteiro a partir de funções `vHome`, `vMonth`, `vBook`, `vAdd`, `vEdit`, `vCh` (`vBingo`, `vAlfa`, `vBest`, `vBattle`), `vPhotos` e `vLogin`.
- Toda interação passa por **um** listener de clique, com `data-act="…"` e um `switch`.
- Texto vindo de dados sempre por `esc()`. Imagens sempre por `safeSrc()`, que aceita `data:`, `blob:`, `https:` e `sb:`.
- `soft()` re-renderiza sem atrapalhar quem está digitando.
- Navegação inferior fixa com 5 abas: Estante, Meses, + (adicionar), Desafios e Fotos.

## 4. Dados

### Supabase (ver `supabase.sql`)
- `public.books (id text PK, user_id uuid default auth.uid(), data jsonb, updated_at)`
- `public.settings (user_id uuid PK, data jsonb, updated_at)`
- RLS ligado nas duas tabelas, com política "só o próprio usuário" (`user_id = auth.uid()`) para tudo.
- Bucket privado `fotos` (10 MB, jpeg/png/webp). Caminho `<user_id>/<id>.jpg`, com políticas que liberam só a própria pasta.
- Função `public.ping()`, usada para manter o projeto acordado.
- Auth: e-mail e senha com confirmação por e-mail. Site URL = `https://glievana.github.io/diario-de-leituras/`.

### Objeto do livro (`books.data`)
```js
{
  id, title, author, genre, pages, format,          // format: Físico, Físico (TAG), Físico (emprestado), Digital (Kindle), Digital (Livros), Audiobook
  status,                                           // 'lendo' | 'lido' | 'abandonado'
  start, end,                                       // 'AAAA-MM-DD'
  month, year,                                      // derivados de end (ou start) por derive()
  days,                                             // derivado: (end - start) + 1
  rating,                                           // 0..5
  tropes: [], synopsis, synopsisFromAI, experience, quotes: [],
  cover: { src }, images: [{ src, shape }],         // src 'sb:<caminho no bucket>' ou https
  color,                                            // cor dominante da capa (#hex)
  bingoHints: [],                                   // índices 0..24 sugeridos para o bingo
  createdAt, updatedAt
}
```
Fotos guardadas como `sb:<path>` são resolvidas por `createSignedUrls` (validade de 7 dias), com cache em `localStorage['diario-urls']`.
Também há um cache offline de livros e desafios em `localStorage['diario-cache-v1']`.

### Desafios (`settings.data`), sempre por ano
```js
{
  goal:   { '2026': 50 },
  bingo:  { '2026': { cells: [25 textos], marks: { '<i>': bookId } } },   // célula 12 = "livre"
  alpha:  { '2026': { 'A': bookId, … } },
  best:   { '2026': { '1': bookId, … } },                                 // mês → livro
  battle: { '2026': { r1: {0..5: bookId}, r2: {0..1: bookId}, fin: bookId } }
}
```

### Formato do backup (exportar/importar)
```json
{ "app": "diario-leituras", "version": 1, "exportedAt": "…",
  "books": [ … ], "S": { … }, "images": { "<src original>": "data:image/jpeg;base64,…" } }
```
O importador sobe as imagens de `images` para o bucket e reescreve `src` para `sb:…`. Ele aceita backups do app antigo, em que as fotos usavam `/_blob/<id>`, desde que o arquivo traga o mapa `images`.

## 5. Busca automática do livro

1. **Pelo nome:** Google Books (`langRestrict=pt` e depois sem filtro), com Open Library de reserva.
2. Ao escolher um resultado, `enrich()` completa páginas, sinopse e categorias usando outras edições do mesmo título e o Open Library.
3. `genrePt()` traduz as categorias para gênero em português.
4. `guessTropes()` deduz até 5 tropes por regex na sinopse e nas categorias (lista `TROPES`). É heurística, editável antes de salvar.
5. A capa é baixada e guardada no bucket. Se o download falhar por CORS, fica o link https.
6. **Pela foto da capa:** botão "Foto da capa". O OCR roda no aparelho com tesseract.js 5.1.1 (carregado sob demanda do jsdelivr, idiomas `por`+`eng`), pega as linhas de texto maiores e busca por elas. A foto tirada vira a capa.

Não existe IA no app publicado: ela foi retirada porque, fora do Claude, não é gratuita.

## 6. Estado atual (10/12/2026)

- **No ar (commit `55dc505`):** versão com Supabase, login, backup e girassóis de fundo. `sw.js` está em `diario-v2`.
- **Pronto mas NÃO publicado:** o preenchimento automático de gênero, páginas e tropes, e a leitura da capa por foto (OCR). Os arquivos `index.html` e `sw.js` atualizados (`sw.js` em `diario-v3`) foram enviados no chat em 03/12 e também estão no pacote `diario-de-leituras-migracao.zip`, que traz a pasta completa e atualizada (com o workflow do item 3 da seção 7 já criado). Eles precisam ir para o repositório. Para saber se a versão no repositório já tem isso: `grep -c guessTropes index.html` dá 0 se ainda não tiver.
- Testes feitos com Playwright e um Supabase falso:
  - login;
  - busca e escolha de livro;
  - salvar livro e anotar experiência;
  - importar backup com fotos e fazer backup;
  - OCR de uma capa de exemplo, que leu "TETO PARA DOIS" e preencheu 368 páginas, Romance e "proximidade forçada".
- No ar, conferido: o `ping` responde 200, ler `books` sem login dá 401 e o service worker está ativo.

## 7. Pendências (em ordem)

1. **Publicar a atualização de 03/12** (seção 6).
2. **Chave da Google Books API:** sem chave, o Google responde 429 e a reserva (Open Library) acha mal títulos em português. Criar no Google Cloud com conta pessoal: ativar a Books API, criar a chave e restringir a `https://glievana.github.io/*` e só à Books API. Depois colocar em `config.js` → `googleBooksKey`.
3. **Tarefa para o Supabase não pausar:** o plano Free pausa depois de 7 dias sem uso. Criar `.github/workflows/manter-supabase-acordado.yml`:
   ```yaml
   name: Manter o Supabase acordado
   on:
     schedule:
       - cron: '17 12 */3 * *'
     workflow_dispatch:
   jobs:
     ping:
       runs-on: ubuntu-latest
       steps:
         - name: Chamar o banco
           run: |
             curl -fsS -X POST "https://snapzkmlwbyerzqjdgkt.supabase.co/rest/v1/rpc/ping" \
               -H "apikey: <publishable key de config.js>" \
               -H "Content-Type: application/json" -d '{}'
   ```
4. **Livros do app antigo:** ficam no artifact de outra conta do Claude. Precisa adicionar lá um botão "Exportar" que gere o JSON do formato da seção 4, com o mapa `images` em base64 (as fotos lá são `/_blob/<id>`), e depois importar pelo menu ☰ → Importar backup.
5. **Depois que a Adna criar a conta:** opcionalmente desligar novos cadastros no Supabase (Authentication → Sign In / Providers → desativar "Allow new users to sign up").
6. **Permissão de push:** a sessão na nuvem não conseguia enviar ao repositório. Para o Claude Code enviar, ou se usa o Claude Code local com o `git` já logado, ou se instala o GitHub App do Claude no repositório.

## 8. Como rodar e publicar

Rodar local:
```bash
cd diario-de-leituras
python3 -m http.server 8080     # abrir http://localhost:8080
```
O login funciona em localhost, mas os links de e-mail (confirmação e senha) apontam para o Site URL publicado. Para testar o fluxo de e-mail local, adicionar `http://localhost:8080/` em Authentication → URL Configuration → Redirect URLs.

Publicar: commit e push na `main`, e o GitHub Pages atualiza em 1 a 2 minutos.
**Toda vez que mudar arquivos do app, subir a versão em `sw.js`** (`const V = 'diario-vN'`), senão o iPhone continua com a versão antiga em cache.
No iPhone, a pessoa fecha e abre o app para pegar a versão nova.

## 9. Regras de produto (o que a dona pediu)

- Interface toda em **português do Brasil** e **estilo único** (creme, terracota e coral, com os girassóis), sem misturar estéticas.
- O mês de um livro é o mês em que ela **terminou** de ler.
- O número de dias de leitura é sempre **calculado pelas datas**, contando o dia de início e o de conclusão.
- Os desafios **nunca** são marcados sozinhos: só sugestões que ela aceita.
- Uso pessoal: não é produto, não é para vender.
- No iPhone, ditado só pelo microfone do teclado. O botão de gravação do app antigo dependia do Claude e saiu.

## 10. Prompt inicial sugerido para o Claude Code

> Leia `MIGRACAO-CLAUDE-CODE.md` na raiz do repositório `diario-de-leituras`. É um PWA estático (um `index.html` com JS puro) com Supabase. Primeiro confira se a versão do repositório já tem `guessTropes` e `coverocr`. Se não tiver, copie os arquivos da pasta do pacote de migração por cima do repositório e me mostre o diff antes do push. Depois siga as pendências da seção 7, uma de cada vez, me mostrando o que vai mudar antes de dar push. Mantenha as regras da seção 9 e suba a versão do `sw.js` a cada deploy.
