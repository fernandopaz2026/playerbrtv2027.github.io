# Publicar o Vibe IPTV no GitHub Pages (e abrir no celular)

Endereço de destino: `https://fernandopaz2026.github.io/playerbrtv2027.github.io/`

## O que causava a tela preta

Foram **três** problemas, todos já corrigidos nestes arquivos:

1. **Foi publicado o projeto-fonte, não o site pronto.** O `index.html` do projeto aponta para `/src/main.tsx`. Navegador não executa `.tsx`, e o caminho começa com `/`, então ele procura na raiz do domínio (`fernandopaz2026.github.io/src/main.tsx`), fora do repositório → erro 404 → sobra só o fundo escuro `#05070c` (a tela preta do seu print). O site precisa ser **gerado** (`npm run build`) e a pasta gerada (`dist`) é que vai para o GitHub.
2. **O projeto não compilava**, então não havia como gerar o site: `src/store/player.tsx` tinha uma aspa faltando (`from '../lib/net`) e `src/lib/fetcher.ts` usava uma variável que não existe (`settings` em vez de `options.settings`). Corrigi os dois.
3. **O Vite gerava caminhos absolutos** (`/assets/...`). Em GitHub Pages de projeto (`usuario.github.io/repositorio/`) isso também dá 404. Configurei `base: './'` em `vite.config.ts` (caminhos relativos), e o mesmo build passa a funcionar em qualquer pasta.

O roteamento já usava `HashRouter` (`#/live`, `#/movies`…), por isso recarregar a página em qualquer tela funciona no GitHub Pages.

## Como publicar — escolha UMA forma

### A) Mais simples: subir o site já pronto (não precisa de Node)

1. Descompacte `playerbrtv-site-para-github-pages.zip`.
2. No repositório, **Add file → Upload files** e arraste **todo o conteúdo** da pasta (`index.html`, `assets/`, `favicon.svg`, `.nojekyll`) para a **raiz** do repositório. Se já houver um `index.html` e a pasta `src/` do projeto-fonte, pode substituir/apagar — o que importa é o `index.html` da raiz ser o do site pronto (ele contém `./assets/index-….js`).
   - Se o seu sistema esconder o `.nojekyll` (arquivo que começa com ponto), tudo bem: o site funciona sem ele.
3. **Settings → Pages → Build and deployment → Source: “Deploy from a branch”** → Branch `main` → pasta **`/ (root)`** → Save.
4. Espere 1 a 3 minutos e abra o endereço. No celular, se ainda aparecer preto, abra em **aba anônima** (o navegador guarda a versão antiga).

Teste rápido: `…/playerbrtv2027.github.io/favicon.svg` deve mostrar um ícone azul. Se aparecer “404”, os arquivos não estão na raiz do repositório.

### B) Automático: subir o código corrigido

1. Descompacte `playerbrtv-fonte-corrigido.zip` e envie **tudo** para o repositório (inclusive a pasta `.github`).
2. **Settings → Pages → Source: “GitHub Actions”**.
3. A cada envio para `main`, o GitHub compila e publica sozinho (acompanhe na aba **Actions**).

## Atenção: no celular, via GitHub Pages, o que funciona e o que não funciona

O Vibe IPTV foi feito para rodar no PC em `http://localhost`. No GitHub Pages ele abre por **HTTPS**, e isso limita:

- ✅ Adicionar lista por **arquivo** ou **colando o conteúdo** funciona (não usa rede).
- ⚠️ **Baixar lista por URL e reproduzir** só funciona se o endereço for **https** e o servidor liberar **CORS**. A maioria dos provedores IPTV usa `http://` e não libera CORS: o navegador **bloqueia** (conteúdo misto). O app tenta trocar `http://` por `https://`, mas só dá certo se o provedor aceitar HTTPS.
- ❌ O proxy do projeto (`PROXY.bat`) escuta só em `127.0.0.1` **do PC**; o celular não consegue usá-lo.

Caminhos que resolvem de verdade: (1) abrir um player servido pelo seu PC na **rede local** (o Sinal, entregue junto, foi feito para isso: `iniciar-rede-local-windows.bat`); ou (2) ter um **proxy HTTPS próprio** (por exemplo um Cloudflare Worker na sua conta).

## O que eu testei e o que não testei

- ✅ Simulei o GitHub Pages (site em subpasta; qualquer outro caminho do domínio dá 404) com Chrome em tela de celular: **o site anterior (fonte) e o build sem `base` ficam pretos; o corrigido carrega**, adiciona uma lista colada, mostra os canais e recarrega em `#/live` sem erros.
- ⛔ Não testei a **reprodução** com o seu provedor, nem num celular físico.
