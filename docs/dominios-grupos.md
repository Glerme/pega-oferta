# Domínios dos links de grupos

O painel e a gestão dos domínios usam a URL HTTPS em `NEXT_PUBLIC_APP_URL`, por exemplo `https://painel.exemplo.com.br`. Essa URL também é o endereço padrão dos links de grupo. Painel, grupos, histórico e cliques usam o mesmo serviço e o mesmo SQLite. O endereço global de Rastreamento continua disponível para os fluxos legados de link próprio e bio.

## Configurar um grupo

1. Em **Configurações → Domínios**, adicione o domínio ou subdomínio que você controla. Exemplos de formato são `meudominio.com.br` e `links.meudominio.com.br`.
2. Publique o TXT mostrado no painel. Alguns provedores pedem apenas `_pega-oferta` no campo de nome do registro se você já estiver na zona do domínio. Mantenha esse TXT para as próximas verificações.
3. Aponte o domínio para o proxy que já atende o painel. Use CNAME para o host do painel quando o seu provedor permitir. No domínio raiz, use A e, se o proxy também atender IPv6, AAAA com os IPs públicos do proxy, ou use ALIAS/flattening oferecido pelo DNS.
4. Configure o host no proxy e assegure que ele sirva o certificado HTTPS do domínio. Clique em **Verificar agora**. A checagem confirma o TXT, verifica todos os endereços A/AAAA anunciados e exige resposta HTTPS deste serviço em cada um deles. O proxy emite e renova o certificado.
5. Em **Meus Grupos → Configurar**, escolha o **Domínio dos links** e salve. O domínio precisa estar ativo para seleção.

Os envios de ofertas para grupos usam `/l/<código>` no corpo da mensagem e na prévia. A mesma oferta tem códigos e cliques distintos por destino, mesmo quando dois grupos usam o mesmo domínio. A atribuição de afiliado é aplicada antes do encurtamento. Amazon sai com o link direto. As mensagens e os códigos já registrados continuam no histórico. Os links `/ir/<id>` continuam no endereço do painel. Ofertas novas, e ofertas cujo destino for trocado, só redirecionam (e contam clique) para lojas e formatos de afiliado reconhecidos, incluindo `mercadolivre.com/sec`; o painel recusa trocar o destino por outro não reconhecido. Ofertas que já existiam quando esta versão foi instalada ficam marcadas, por uma migração única do banco (tabela `ofertas_legado`, que nenhuma API ou coleta escreve), e mantêm o destino público já gravado enquanto esse destino não for trocado. `/l/<código>` não mudou.

O domínio padrão é usado se a seleção estiver vazia, pausada ou indisponível. Para domínios escolhidos, o próximo envio após cinco minutos refaz a checagem, inclusive após uma falha. Entre checagens, vale o último resultado observado. **Verificar agora** atualiza o estado imediatamente. Sem URL HTTPS padrão, uma instalação local conserva o fluxo anterior de encurtamento global ou entrega o link de afiliado.

## Domínio no EasyPanel (instalação com Traefik)

O proxy desta instalação é o Traefik do EasyPanel, que gera as rotas a partir de **Domínios** do serviço `apps_pega-oferta`. O painel (`NEXT_PUBLIC_APP_URL`) é um domínio **sem** Path e os domínios de grupo ficam restritos a `/l/`. A aplicação ainda recusa qualquer rota além de `/l/verificar` e `/l/<7 caracteres>` (GET/HEAD) nesses hosts. O mesmo guia aparece em **Configurações → Domínios**, sempre com exemplos fixos (`meudominio.com.br`, `painel.exemplo.com.br`, `203.0.113.10`); os valores reais (TXT, destino do CNAME e IP) ficam só no cartão de cada domínio.

1. No serviço, em **Domínios → Adicionar domínio**, informe o host do grupo, ligue HTTPS (certificado automático) e a porta `3000`. Preencha `/l/` nos **dois** campos de caminho do EasyPanel: o do domínio (Path que a rota Traefik casa) e o do destino (caminho enviado à aplicação). Os dois com `/l/` fazem o pedido chegar como `/l/<código>`. Não use StripPrefix nem reescrita que remova `/l/`: a aplicação só serve `/l/verificar` e `/l/<7 caracteres>` e responde 403 a qualquer outro caminho nesses hosts. A rota vira `Host(...) && PathPrefix("/l/")`. Repita por domínio.
2. Confirme que o domínio do painel continua sem Path e que `NEXT_PUBLIC_APP_URL` e `PEGA_CONFIAR_PROXY` (se usado) estão nas variáveis do serviço. Mudar `NEXT_PUBLIC_APP_URL` exige novo build.
3. Verifique o último salto: `curl -sI https://<host-do-grupo>/` deve dar 404 do Traefik (fora de `/l/`), e `https://<host-do-grupo>/l/verificar` deve responder 200 com a prova de texto. Se for ligar `PEGA_CONFIAR_PROXY=1`, confirme que o Traefik repassa o IP real e que a porta 3000 não está publicada no host.
4. Ajuste a sonda de saúde, se houver, como descrito em **Sonda de saúde HTTP**.
5. Em **Configurações → Domínios**, clique em **Verificar agora** e só então escolha o domínio nos grupos.

### Se `/l/verificar` falha

Teste de fora, `curl -isS https://<host-do-grupo>/l/verificar`, e de dentro do último salto, `curl -isS -H "Host: <host-do-grupo>" http://127.0.0.1:3000/l/verificar`. O esperado é 200 com a prova de texto.

- **404 sem corpo da aplicação (página do Traefik):** a rota não existe para esse host ou caminho. Confira se o domínio foi adicionado no serviço, se o Path do domínio é `/l/` e se a porta é `3000`.
- **404 "Domínio não encontrado." (texto da aplicação):** o proxy chegou, mas o host não está cadastrado em **Configurações → Domínios**, ou chegou com outro `Host`. Cadastre o domínio ou faça o proxy preservar o `Host` original.
- **403 "Endereço ou rota não permitidos":** o caminho chegou diferente de `/l/verificar` (campo de destino vazio, `/`, StripPrefix ou reescrita), o método não é GET/HEAD, ou o `Host` não é o cadastrado. Confira os dois campos de caminho e remova StripPrefix.
- **301/302/308 (redirect):** o proxy ou o provedor redireciona HTTP→HTTPS ou para `www`. A verificação não segue redirects: use o host exato cadastrado e deixe o HTTPS responder direto nele.
- **Erro de certificado ou timeout:** o HTTPS não foi emitido ou o DNS ainda não aponta ao proxy. Confira os registros A/AAAA/CNAME (e o TXT) com `dig`, aguarde a propagação, e depois a emissão do certificado no EasyPanel. Todos os IPs A/AAAA anunciados precisam responder.
- **200 com texto diferente ou 502/503:** outro serviço responde nesse host, ou a aplicação está fora. Veja os logs do serviço e a porta `3000`.

### Registro de ambiente e pendências

**Confirmado pelo painel (somente isto):** no domínio Achado Ninja, o controle (TXT), o DNS e o HTTPS foram verificados com esse mapeamento de Path `/l/`. Não se estende a outros domínios nem ao restante da instalação.

**Ainda pendente de checagem no ambiente real:**
- cabeçalhos do último salto no Traefik (`Host`, `X-Real-IP`, `X-Forwarded-Proto`) e porta `3000` não publicada, antes de ligar `PEGA_CONFIAR_PROXY=1`;
- abertura de um link curto `/l/<código>` real pelo domínio de grupo (302 ao destino e clique registrado);
- a sonda de saúde HTTP (ou o healthcheck do EasyPanel) funcionando com o `Host` do painel em `/l/ping`.

**Reversão no EasyPanel.** Antes de reimplantar a versão anterior (que não isola hosts por rota), mantenha os domínios de grupo com Path `/l/` no Traefik, para que continuem sem alcançar painel e API. Depois reimplante a imagem/commit anterior e remova `PEGA_CONFIAR_PROXY` se não era usada antes. Para só parar de usar um domínio, escolha **Padrão** nos grupos ou **Pausar** o domínio (veja Reversão abaixo) e mantenha a rota enquanto houver links publicados.

## Registro.br

1. No registro.br, abra o domínio e vá em **DNS → Editar zona**. Se pedir, ative o DNS do Registro.br (modo avançado); pode levar algumas horas. Se o domínio usa outros servidores DNS (por exemplo, Cloudflare), crie os registros lá.
2. **Nova entrada TXT**: Nome `_pega-oferta`, valor igual ao TXT mostrado na tela (`pega-oferta=...`). O Registro.br completa o domínio sozinho; não escreva o domínio no Nome.
3. **Domínio raiz** (`meudominio.com.br`): entrada **A** com o Nome em branco e o IP do servidor (ex.: `203.0.113.10`). O Registro.br não aceita CNAME no raiz.
4. **Subdomínio** (`links.meudominio.com.br`): entrada **CNAME** com Nome `links` apontando para o host do painel (ex.: `painel.exemplo.com.br`). O `www` é opcional, também por CNAME.
5. Salve, espere a propagação (minutos a horas), cadastre o domínio no proxy/EasyPanel e clique em **Verificar agora**.

## Proxy e HTTPS

Exemplo de configuração Caddy para uma VPS. Faça o bloco de sites corresponder aos nomes que você administra. Em Docker, use `pega-oferta:3000` como upstream na rede interna do compose. Em túnel, configure nomes explicitamente e mantenha o mesmo isolamento de rotas e de cabeçalhos no último salto.

```caddyfile
{
	servers {
		strict_sni_host on
	}
}

(pega_origem) {
	reverse_proxy 127.0.0.1:3000 {
		header_up Host {host}
		header_up X-Forwarded-Host {host}
		header_up X-Forwarded-Proto https
		header_up X-Real-IP {remote_host}
		header_up -X-Forwarded-Ssl
		header_up -X-Pega-Segredo
	}
}

painel.exemplo.com.br {
	import pega_origem
}

meudominio.com.br, links.meudominio.com.br {
	@links {
		method GET HEAD
		path_regexp links ^/l/(verificar|[A-Za-z0-9]{7})$
	}
	handle @links {
		import pega_origem
	}
	handle {
		respond 404
	}
}
```

- Restrinja a porta da aplicação a loopback ou à rede privada do proxy. Configure o proxy para preservar o `Host` real e sobrescrever os cabeçalhos de encaminhamento e IP. A aplicação decide o acesso pelo `Host` e checa as rotas de links mesmo atrás do proxy. Preserve a autenticação por segredo para os processos locais.
- Com uma URL pública HTTPS, a administração fica no host de `NEXT_PUBLIC_APP_URL`. As chamadas internas autenticadas à API continuam funcionando via loopback. `PEGA_HOSTS_PERMITIDOS` serve para instalações sem URL pública HTTPS.
- **Visitantes únicos e `PEGA_CONFIAR_PROXY`.** Vazio por padrão: a aplicação ignora `X-Real-IP` e `/l/` identifica o visitante só pelo navegador (User-Agent) e pelo dia. Todos os visitantes com o mesmo navegador viram um só, e o mesmo navegador repetido em menos de 30 s no mesmo código conta uma vez, então o total de únicos fica abaixo do real. Com `PEGA_CONFIAR_PROXY=1` a aplicação passa a usar `X-Real-IP` (hash do IP + navegador + dia, sem guardar o IP) e também confia em `X-Forwarded-Proto` para o cookie seguro. Ligue somente se a porta da aplicação for inacessível de fora e o último proxy sobrescrever `X-Real-IP` e `X-Forwarded-Proto` (o Caddy acima faz isso; no Traefik/EasyPanel confira os cabeçalhos recebidos). Com CDN na frente, o proxy precisa receber o IP real da CDN antes de sobrescrever. Ligar sem isso permite a qualquer visitante forjar o IP. A leitura de cabeçalhos em `/bio` não depende desta variável.
- **Sonda de saúde HTTP.** Com `NEXT_PUBLIC_APP_URL` em HTTPS, só o host do painel é aceito; uma sonda simples em `http://127.0.0.1:3000/` recebe 403 (de propósito, para o loopback não abrir o painel nem as APIs). Use uma sonda que envie o `Host` do painel e uma rota pública sem dados, por exemplo `curl -fsS -H "Host: painel.exemplo.com.br" http://127.0.0.1:3000/l/ping`, que responde `pega-ok`. Não adicione `127.0.0.1` nem hosts arbitrários a `PEGA_HOSTS_PERMITIDOS` para satisfazer a sonda. O healthcheck do Docker/compose do projeto não muda.
- Deixe a emissão e a renovação HTTPS com o proxy. A validação da aplicação estabelece TLS com o IP público já checado, usando SNI e certificado do domínio e sem seguir redirects. A aplicação usa a resposta da rota de verificação para distinguir esta instalação de outro serviço.

## Reversão

Escolha **Padrão** no grupo ou **Pausar** no domínio para fazer os próximos envios usarem o host padrão. Pausar mantém o domínio cadastrado e preserva os códigos publicados. Mantenha DNS, certificado e rota pública do host antigo enquanto precisar atender esses links. Se remover DNS ou proxy, os links que já foram publicados naquele endereço deixam de chegar à aplicação.

As tabelas de domínios e associações de hosts e a coluna do grupo são aditivas. Para voltar à versão anterior, preserve uma cópia da pasta de dados. O código anterior consegue continuar atendendo os redirecionamentos com as tabelas originais. Mantenha a allowlist de rotas públicas no proxy antes de apontar os domínios para a versão anterior, pois ela não aplica o novo isolamento. Restaure um backup prévio somente se aceitar perder os dados registrados depois da cópia.
