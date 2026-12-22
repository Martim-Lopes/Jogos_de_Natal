# Jogos de Natal em Família

Aplicação web local para animar a noite de Natal em família através da televisão da sala, controlada pelo computador do organizador e jogada nos telemóveis dos convidados.

Corre totalmente **offline-first**, sem dependências npm, sem CDNs e sem build steps: Node.js puro no servidor e HTML/CSS/JS vanilla no frontend.

## Os 3 ecrãs

Depois de arrancar o servidor, substitui `192.168.1.50` pelo IP da tua rede local (por omissão na porta `8085` via Docker ou `3000` diretamente com Node):

- **Televisão** (`http://192.168.1.50:8085/tv`): ecrã adaptável a qualquer resolução e proporção (`100dvh`), com o jogo atual, placar das equipas, temporizador, código QR e áudio (música de fundo e efeitos sonoros). Prime Enter ou clica uma vez para ativar o som.
- **Painel do organizador** (`http://192.168.1.50:8085/admin`): controlo de jogos, equipas (2 a 8), fotos, ponto de foco do zoom, palavras, música e pontuações em tempo real.
- **Telemóveis** (`http://192.168.1.50:8085/jogar`): interface mobile para os convidados entrarem no Quiz de Fotos Antigas (ou através do código QR exibido na TV).

> **Aviso de segurança:** por opção, o painel `/admin` não tem palavra-passe. Utiliza a aplicação apenas numa rede local de confiança e não partilhes o endereço `/admin` com os jogadores.

## Jogos incluídos

### Interativos (ao vivo)
- **Quiz de Fotos Antigas (com Zoom integrado)**: cada fotografia começa ampliada a 10× no ponto de foco escolhido no `/admin` e afasta-se suavemente até à imagem completa durante o tempo da ronda. Os convidados respondem nos telemóveis (`/jogar`) e ganham pontos consoante a rapidez. Inclui ranking intermédio animado entre rondas.
- **Vozes ao Contrário**: gere turnos entre equipas e sorteia palavras de Natal sem repetir, mantendo a palavra escondida na TV até ser revelada (para usar com uma app externa de inversão de áudio).
- **Roleta de Desafios**: sorteio animado na TV com desafios e castigos para animar a sala.

### Jogos de sala (regras na TV)
Roubo de Prendas, Mímica em Cadeia, Corrida de Embrulhos, Dança Congelada, Duas Verdades e Uma Mentira, e Dobragens Malucas.

## Estrutura do projeto

```text
.
├── Dockerfile
├── docker-compose.yml
├── server.js              # Servidor HTTP, API, SSE em tempo real e HTTP Range (206)
├── public/
│   ├── shared.js          # Constantes, jogos, desafios e cálculo do zoom
│   ├── style.css          # Tema base e tokens visuais
│   ├── qr.js              # Gerador de QR code local
│   ├── tv.html / .css / .js       # Ecrã da televisão
│   ├── admin.html / .css / .js    # Painel de controlo (inclui mira do zoom)
│   └── jogar.html / .css / .js    # Ecrã dos telemóveis
└── musica/                # Coloca aqui as tuas músicas (.mp3, .ogg, .m4a, .wav, .opus)
```

A pasta `data/` (estado do jogo e fotos carregadas) é criada automaticamente ao arrancar o servidor e está excluída do Git.

## Como correr

### Com Docker (recomendado)

```bash
docker compose up -d --build
```

Por omissão, `docker-compose.yml` mapeia a porta `8085:3000` (altera se preferires outra porta livre).

Comandos úteis:

```bash
docker compose logs -f   # ver logs e erros
docker compose down      # parar o servidor
```

### Sem Docker

Requer Node.js 18 ou superior:

```bash
node server.js
```

## Configuração

### Código QR e `PUBLIC_URL`
Por omissão, o código QR na TV usa o endereço pelo qual abriste `/tv`. Se abrires a TV em `localhost` ou atrás de um domínio/proxy inverso, define `PUBLIC_URL` em `docker-compose.yml` (ex.: `http://192.168.1.50:8085`) ou preenche o campo **Link dos telemóveis para o QR** no separador *Ao vivo* do `/admin`.

### Pastas persistentes
- **`data/`**: guarda `state.json` (equipas, palavras, pontuações, configuração) e `data/photos/` (fotografias carregadas em JPEG, PNG ou WebP). Faz cópia desta pasta se quiseres guardar o progresso; não edites `state.json` com o servidor a correr.
- **`musica/`**: coloca aqui ficheiros `.mp3`, `.ogg`, `.m4a`, `.wav` ou `.opus` para os escolheres no separador *Música e som* do `/admin`. O servidor suporta HTTP Range (`206`) para evitar engasgos em Smart TVs e Safari/iOS.

### Fotos e ponto de foco do zoom
O envio no `/admin` aceita JPEG, PNG e WebP e redimensiona automaticamente as imagens no browser antes de as enviar. Depois de carregar, clica na fotografia (no separador *Fotos* ou na pré-visualização *Ao vivo*) para definir exatamente onde começa o zoom na TV. Ficheiros HEIC do iPhone podem não ser suportados por alguns browsers — converte para JPG ou PNG se aparecer erro.

### Proxy inverso (Nginx)
O servidor comunica em tempo real via Server-Sent Events (SSE). Se usares Nginx ou outro proxy inverso, desliga o buffer para a TV e os telemóveis receberem atualizações imediatas:

```nginx
location / {
    proxy_pass http://127.0.0.1:8085;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_read_timeout 1h;
    client_max_body_size 30m;
}
```
