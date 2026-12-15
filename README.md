Vibe IPTV — player IPTV local
Aplicativo de IPTV para rodar no seu computador Windows, com a aparência de um app de Smart TV premium: tema escuro, navegação por mouse, teclado e controle remoto, player HLS e tudo salvo localmente (IndexedDB).

Sem conteúdo incluído. O Vibe IPTV não traz canais, filmes, séries, playlists, EPG nem assinaturas. Você usa apenas as listas e contas às quais tem acesso autorizado. O projeto não contorna DRM, paywall ou restrição de provedor.

1. Requisitos
Item	Versão
Windows	10 ou 11
Navegador	Google Chrome ou Microsoft Edge (atualizados)
Node.js	18 ou superior (LTS recomendado) — https://nodejs.org
Firefox funciona parcialmente: HLS via hls.js é suportado, mas alguns codecs podem falhar.

2. Instalação (Windows)
Instale o Node.js LTS (https://nodejs.org) e reinicie o computador se ele pedir.
Extraia o .zip do projeto em uma pasta, por exemplo C:\VibeIPTV.
Dê duplo clique em INICIAR.bat.
Na primeira execução o INICIAR.bat:

verifica se o Node.js está instalado;
roda npm install (pode levar alguns minutos);
sobe o servidor local e abre http://localhost:5188 no navegador.
Nas próximas vezes ele abre direto. Para encerrar, feche a janela preta ou pressione Ctrl+C.

Instalação manual (opcional)
Copynpm install
npm run dev        # desenvolvimento em http://localhost:5188
Build de produção:

Copynpm run build      # gera a pasta dist/
npm run preview    # serve o build em http://localhost:5188
3. Adicionar sua lista
Clique em Adicionar lista (barra lateral) ou Configurações → Playlists → Adicionar playlist.

M3U / M3U8
Três formas:

URL: cole o endereço da lista (ex.: https://provedor.com/lista.m3u). A lista é baixada novamente a cada atualização.
Arquivo: importe um .m3u, .m3u8 ou .txt (até 40 MB). O conteúdo fica salvo localmente.
Colar conteúdo: cole o texto da lista (#EXTM3U...).
O parser entende #EXTINF com tvg-id, tvg-name, tvg-logo, group-title, tvg-chno, catchup, catchup-source, catchup-days, além de #EXTGRP e do cabeçalho url-tvg (EPG).

Classificação automática: itens em /movie/ ou com extensão de vídeo entram em Filmes; itens em /series/ ou com padrão S01E02 / 1x02 entram em Séries; o resto vai para TV ao vivo. É uma heurística — se um provedor usar caminhos atípicos, o item pode cair na categoria errada.

Xtream Codes
Informe nome, servidor, usuário e senha. O app usa player_api.php para categorias, canais, filmes, séries, e xmltv.php para o EPG.

URLs de mídia geradas:

ao vivo: /live/{usuário}/{senha}/{id}.m3u8
filmes: /movie/{usuário}/{senha}/{id}.{ext}
episódios: /series/{usuário}/{senha}/{id}.{ext}
Múltiplas listas
Você pode ter quantas quiser: Atualizar, EPG, Editar e Excluir ficam em Configurações. Os ids dos itens são estáveis entre atualizações, então favoritos e histórico continuam válidos.

4. EPG (guia de programação)
M3U: o app lê url-tvg do cabeçalho ou a URL de EPG que você informar; ao adicionar a lista, o EPG é carregado em segundo plano.
Xtream: usa o xmltv.php do próprio servidor. Por poder ser grande, não baixa sozinho: clique em EPG na tela do guia (ou em Configurações, no cartão da lista).
O guia abre no horário atual, com linha vermelha de "agora", programas por canal, e cada programa abre detalhes com descrição. Catch-up é oferecido quando o provedor declara suporte.

Formatos: XMLTV .xml e .xml.gz (descompactado pelo próprio navegador).

5. Catch-up (programas anteriores)
Xtream: canais com tv_archive ganham o botão de assistir programa passado (via streaming/timeshift.php).
M3U: usa catchup-source com marcadores ({utc}, {lutc}, {start}, {end}, {duration}, {date}, {Y}{m}{d}{H}{M}) ou catchup="default".
Se o provedor não informar suporte, a interface diz isso claramente em vez de simular.

6. Player
HLS via hls.js, com fallback para HLS nativo do navegador (Configurações → Reprodução).
Play/pause, volume, mudo, tela cheia, mini player (continua tocando enquanto você navega).
Seleção de faixas de áudio, legendas e qualidade quando o stream oferece.
Indicador de carregamento e mensagens de erro específicas (CORS, codec, manifesto inválido, buffer travado).
Retomada automática da posição em filmes e episódios; próximo episódio automático (opcional).
7. Atalhos de teclado / controle remoto
Tecla	Ação
Setas	Navegar entre cartões, menus e botões
Enter	Abrir / ativar o item em foco
Esc	Voltar uma tela; fechar modal; sair do player
Espaço	Pausar / continuar (no player)
F	Tela cheia
M	Mudo
↑ / ↓ (no player)	Volume
← / → (no player)	Avançar/voltar 10 s (vídeo sob demanda)
Tab/Shift+Tab também funcionam. O foco é sempre visível (anel azul) e a interface esconde o cursor do mouse quando você navega por teclado.

8. Proxy local opcional (somente se precisar)
Alguns provedores não enviam cabeçalhos CORS e o navegador bloqueia a leitura da lista/EPG. O projeto inclui um proxy local opcional:

Dê duplo clique em PROXY.bat (ou npm run proxy).
Em Configurações → Rede e proxy, ative "Usar proxy local" e clique em Testar proxy.
Mantenha a janela do proxy aberta enquanto usar o app.
O que ele faz e o que não faz:

escuta apenas em 127.0.0.1:8787;
só aceita http/https e bloqueia endereços internos/privados (proteção contra SSRF);
limita redirecionamentos e tempo de resposta;
não desativa nenhuma proteção do navegador, não contorna DRM, paywall ou login;
não registra credenciais no console.
Se o provedor bloquear mesmo com o proxy, o problema é do provedor — o app informa o erro em vez de fingir que funcionou.

9. Estrutura do projeto
Copyvibe-iptv/
├─ INICIAR.bat               # inicia o app no Windows
├─ PROXY.bat                 # inicia o proxy local opcional
├─ index.html
├─ package.json
├─ vite.config.ts
├─ tailwind.config.js
├─ postcss.config.js
├─ tsconfig*.json
├─ server/
│  └─ proxy.mjs              # proxy local opcional (Node, sem dependências)
└─ src/
   ├─ main.tsx               # entrada
   ├─ App.tsx                # rotas
   ├─ index.css              # tema, variáveis, componentes base
   ├─ types/index.ts         # tipos do domínio
   ├─ i18n/                  # pt-BR (padrão), en, es
   ├─ store/
   │  ├─ db.ts               # IndexedDB (Dexie): schema, settings, wipe
   │  ├─ library.tsx         # playlists, sync M3U/Xtream, EPG, favoritos, histórico
   │  └─ player.tsx          # player HLS, controles, mini player, atalhos
   ├─ lib/
   │  ├─ m3u.ts              # parser M3U robusto
   │  ├─ xtream.ts           # cliente Xtream Codes
   │  ├─ xmltv.ts            # parser XMLTV + mapeamento por tvg-id/nome
   │  ├─ streams.ts          # URLs de mídia, catch-up, mensagens de erro
   │  ├─ fetcher.ts          # fetch com timeout, CORS explicado, redação de credenciais
   │  ├─ format.ts           # datas, durações, normalização, filtro adulto
   │  ├─ history.ts          # regra de "continuar assistindo"
   │  └─ pin.ts              # hash SHA-256 do PIN parental
   ├─ hooks/useKeyboardNav.ts# navegação espacial (setas)
   ├─ components/
   │  ├─ layout/             # sidebar, shell, cabeçalho de página
   │  ├─ ui/                 # modal, cartões, campos, toasts, vazio
   │  ├─ playlists/          # formulário de playlist
   │  ├─ PinPrompt.tsx
   │  └─ ErrorBoundary.tsx
   └─ pages/                 # Home, LiveTV, Movies, MovieDetail, SeriesPage,
                             # SeriesDetail, Favorites, ContinueWatching,
                             # EpgPage, SettingsPage
Copy
10. Dados, privacidade e credenciais
Tudo é salvo no IndexedDB do seu navegador, na sua máquina. Nada é enviado para servidores nossos (não existem).
Usuário/senha Xtream ficam no armazenamento local, necessários para montar as URLs de mídia. Não são escritos em logs; mensagens de erro usam URLs com credenciais mascaradas.
Apagar todos os dados locais (Configurações → Dados locais) remove playlists, credenciais, favoritos, histórico, EPG e configurações.
O PIN parental é guardado como hash SHA-256 com sal — é um bloqueio local, não um cofre criptográfico. Serve para impedir acesso casual a categorias adultas, não para proteger contra alguém com acesso técnico ao navegador.
O filtro de conteúdo adulto é por palavras-chave no nome da categoria; não é um classificador perfeito.
11. Limitações reais (o que depende do provedor/navegador)
Isto é intencional: o app nunca finge uma função que não existe.

CORS — o navegador só lê listas/EPG de servidores que permitem CORS. A solução oferecida é o proxy local opcional, nunca desativar a segurança do navegador.
Codecs — Chrome/Edge reproduzem H.264/AAC em HLS. HEVC, AC-3/E-AC-3 e alguns streams MPEG-TS puro podem não tocar. A mensagem de erro diz exatamente qual foi o caso.
Streams .ts puros (sem .m3u8) não são suportados pelo player HLS atual. Prefira a saída .m3u8 do provedor.
MKV/AVI em VOD normalmente não abrem no navegador (container/codec). MP4 com H.264/AAC funciona.
DRM não é suportado nem contornado.
EPG depende do XMLTV do provedor. Sem EPG, as telas mostram "sem programação" — nunca horários inventados.
Catch-up só aparece quando o provedor declara tv_archive (Xtream) ou catchup (M3U). Se o servidor recusar, o player mostra o erro real.
Classificação M3U é heurística (caminho/extensão/padrão de nome). Listas sem metadados podem cair em TV ao vivo.
Xtream: a URL ao vivo é montada com .m3u8; alguns servidores só servem .ts e o canal pode não abrir.
Mini player é um painel flutuante dentro do app — não é Picture-in-Picture do sistema operacional.
Provedores que exigem User-Agent/Referer específicos não funcionam no navegador (não é possível alterar esses cabeçalhos no <video>); o app avisa isso ao ler a lista.
EPG muito grande pode demorar; o app guarda apenas uma janela de −2 a +3 dias.
12. Solução de problemas
Sintoma	Causa provável	O que fazer
"Não foi possível acessar esse endereço"	servidor fora do ar, URL errada ou CORS	teste a URL no navegador; se abrir e o app falhar, é CORS → use o proxy local
Lista adiciona mas fica vazia	lista sem #EXTINF ou só com streams inválidos	confira o conteúdo colado; veja os avisos exibidos
Canal não abre, erro de manifesto	stream .ts, CORS ou canal offline no provedor	teste outro canal do mesmo provedor; tente pelo app oficial do provedor
Vídeo sem áudio	faixa AC-3	escolha outra faixa de áudio, se existir
EPG vazio	URL de EPG ausente/errada ou ids diferentes	confira tvg-id dos canais x channel id do XMLTV; use a busca "Canais sem EPG"
INICIAR.bat fecha na hora	Node.js não instalado	instale em nodejs.org e rode de novo
Porta 5188 ocupada	outro processo usando	npm run dev -- --port 5189
Proxy não responde	PROXY.bat fechado	abra o PROXY.bat e clique em "Testar proxy"
Tela em branco	build antigo em cache	Ctrl+F5; se persistir, apague node_modules/.vite e rode de novo
13. O que foi verificado neste projeto
Testado em ambiente de desenvolvimento (Chromium) com uma lista e um servidor Xtream de teste locais, criados só para validação (não acompanham o projeto):

importação de M3U por URL, com EPG automático (url-tvg) e 96 programas carregados;
Xtream: login, categorias, canais (com tv_archive), filmes, séries com episódios sob demanda, EPG via xmltv.php, sinopse de filme via get_vod_info;
reprodução HLS ao vivo (M3U e Xtream), MP4 sob demanda, pausa, retomada de posição salva, próximo episódio automático;
grade de EPG com 6 canais de duas listas, abertura no horário atual, detalhes de programa e catch-up;
favoritos (canal/filme), busca sem acento, continuar assistindo, três temas, três idiomas, PIN e limpeza de dados;
npm install, npm run build e npm run typecheck sem erros; navegação por setas/Enter/Esc no build de produção.
Não foi possível testar com provedores reais (nenhuma credencial foi fornecida) nem codecs exóticos/DRM. Nesses casos valem as limitações da seção 11.

14. Aviso legal
Este software é apenas um reprodutor. Você é responsável pelo conteúdo que reproduz e deve usar somente listas e contas às quais tem acesso autorizado, respeitando os termos do seu provedor e a legislação local.