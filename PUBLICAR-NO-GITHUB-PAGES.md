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

---

# Proxy também nos canais e filmes (novo)

Você tinha razão: com o proxy só nas listas, o **vídeo** do canal ainda ia direto ao provedor (bloqueio de CORS / servidor `http://`) e ficava girando. Agora o canal, o filme e o episódio também podem passar pelo proxy, com uma opção própria nas Configurações.

## Como usar

1. Troque o arquivo `server/proxy.mjs` pelo novo (v4, incluído aqui) e abra o proxy (`PROXY.bat` ou `node server/proxy.mjs`). Ele mostra “Vibe IPTV Proxy v4 ativo”.
2. No app: **Configurações → Proxy**
   - ligue **“Usar proxy local (opcional)”** e deixe o endereço `http://127.0.0.1:8787`;
   - ligue **“Usar o proxy também nos canais e filmes (reprodução)”** (**já vem ligado**; desligue só se quiser o vídeo direto).
3. Abra um canal normalmente.

## O que mudou no proxy (v4)

Mantive o que você ajustou (User-Agent `IPTVSmartersPro`, verificação de certificado desligada, bloqueio de rede interna, cabeçalho para páginas https) e corrigi o que impedia canais de tocar:

- **Limite de 45 s**: na versão anterior o tempo de 45 s valia para a conexão **inteira**, então um canal ao vivo ou um filme era cortado aos 45 s. Agora vale só até o provedor responder.
- **HLS completo**: além das linhas de segmento, reescreve `URI="..."` (chaves, áudios, legendas, mapas) e responde direto às playlists filhas. E **não** mexe em listas de canais M3U (antes, uma lista com tipo `mpegurl` tinha todas as URLs trocadas pelo endereço do proxy, e isso ficava gravado na lista).
- **Range**: avançar/voltar no filme funciona (o provedor responde `206`).
- Respostas comprimidas não enviam mais `Content-Length` errado.
- A reescrita usa o endereço pelo qual o proxy foi chamado (funciona também com `PROXY_HOST=0.0.0.0`).

Variáveis opcionais: `PROXY_PORT`, `PROXY_HOST`, `ALLOW_PRIVATE_HOSTS=1` (provedor na sua rede), `PROXY_USER_AGENT`, `PROXY_ALLOWED_ORIGINS=https://fernandopaz2026.github.io` (só esse site pode usar o proxy; **recomendado**, hoje o padrão é qualquer site), `PROXY_STRICT_TLS=1` (exige certificado válido do provedor).

> Dois avisos honestos: (1) com a verificação de certificado desligada, alguém na sua rede poderia interceptar a conexão entre o proxy e o provedor (usuário/senha passam nela); use `PROXY_STRICT_TLS=1` se o seu provedor tem certificado válido. (2) O texto do proxy que você colou aqui no chat perdeu os símbolos `||` e as crases (o chat “come” esses caracteres); no arquivo real isso estaria certo, mas por isso substituí o arquivo inteiro pelo v4 em vez de remendar o trecho.

## Testado

Simulando o GitHub Pages (site em subpasta) + proxy v4 + um provedor falso **sem CORS** (como os reais), em Chrome:
- ✅ lista por URL carrega pelo proxy; lista M3U chega **sem** URLs reescritas;
- ✅ canal HLS **toca** com a opção ligada (8,7 s de reprodução em 9 s) e **não toca** com ela desligada — exatamente o sintoma de ficar girando;
- ✅ filme MP4 toca pelo proxy e avançar no vídeo funciona;
- ✅ playlist mestre/filha/segmentos HLS reescritos; `Range` → `206`; destino em rede privada bloqueado por padrão.
- ⛔ Não testei com o **seu** provedor, nem com canais `.ts` puros: o Chrome não toca MPEG-TS sem uma biblioteca específica (mpegts.js), que este app não tem. Se o seu provedor entrega `.ts`, me avise.

## Importante: continua não funcionando no celular via GitHub Pages

O proxy roda no **PC**, em `127.0.0.1`. No celular, `127.0.0.1` é o **próprio celular**, então a página do GitHub Pages não alcança o proxy. Para o celular, ou você abre o player servido pelo PC na rede Wi-Fi (o **Sinal**, entregue junto, foi feito para isso) ou usa um proxy HTTPS na internet (por exemplo um Cloudflare Worker na sua conta — posso preparar).
