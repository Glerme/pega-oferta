# Domínios dos links de grupos

O painel e a gestão dos domínios usam a URL HTTPS em `NEXT_PUBLIC_APP_URL`, por exemplo `https://painel.exemplo.com.br`. Essa URL também é o endereço padrão dos links de grupo. Painel, grupos, histórico e cliques usam o mesmo serviço e o mesmo SQLite. O endereço global de Rastreamento continua disponível para os fluxos legados de link próprio e bio.

## Configurar um grupo

1. Em **Configurações → Domínios**, adicione o domínio ou subdomínio que você controla. Exemplos de formato são `meudominio.com.br` e `links.meudominio.com.br`.
2. Publique o TXT mostrado no painel. Alguns provedores pedem apenas `_pega-oferta` no campo de nome do registro se você já estiver na zona do domínio. Mantenha esse TXT para as próximas verificações.
3. Aponte o domínio para o proxy que já atende o painel. Use CNAME para o host do painel quando o seu provedor permitir. No domínio raiz, use A e, se o proxy também atender IPv6, AAAA com os IPs públicos do proxy, ou use ALIAS/flattening oferecido pelo DNS.
4. Configure o host no proxy e assegure que ele sirva o certificado HTTPS do domínio. Clique em **Verificar agora**. A checagem confirma o TXT, verifica todos os endereços A/AAAA anunciados e exige resposta HTTPS deste serviço em cada um deles. O proxy emite e renova o certificado.
5. Em **Meus Grupos → Configurar**, escolha o **Domínio dos links** e salve. O domínio precisa estar ativo para seleção.

Os envios de ofertas para grupos usam `/l/<código>` no corpo da mensagem e na prévia. A mesma oferta tem códigos e cliques distintos por destino, mesmo quando dois grupos usam o mesmo domínio. A atribuição de afiliado é aplicada antes do encurtamento. Amazon sai com o link direto. As mensagens e os códigos já registrados continuam no histórico. Os links de oferta antigos em `/ir/<id>` continuam no endereço do painel para os destinos de loja e afiliado aceitos.

O domínio padrão é usado se a seleção estiver vazia, pausada ou indisponível. Para domínios escolhidos, o próximo envio após cinco minutos refaz a checagem, inclusive após uma falha. Entre checagens, vale o último resultado observado. **Verificar agora** atualiza o estado imediatamente. Sem URL HTTPS padrão, uma instalação local conserva o fluxo anterior de encurtamento global ou entrega o link de afiliado.

## Domínio no EasyPanel (instalação com Traefik)

O proxy desta instalação é o Traefik do EasyPanel, que gera as rotas a partir de **Domínios** do serviço `apps_pega-oferta`. Por cada domínio de grupo: **Adicionar domínio** com o host, HTTPS ligado, caminho (Path) `/l/` e porta `3000`. O caminho vira `Host(...) && PathPrefix("/l/")`; a aplicação ainda recusa qualquer rota além de `/l/verificar` e `/l/<7 caracteres>` (GET/HEAD) nesses hosts. Nada muda no Traefik fora do que o EasyPanel gera. O mesmo guia aparece em **Configurações → Domínios**, sempre com exemplos fixos (`meudominio.com.br`, `painel.exemplo.com.br`, `203.0.113.10`); os valores reais (TXT, destino do CNAME e IP) ficam só no cartão de cada domínio.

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
- Para atribuir visitantes únicos a partir do IP, use `PEGA_CONFIAR_PROXY=1` somente atrás de um proxy que sobrescreva `X-Real-IP` e com a origem isolada. Se houver CDN antes do proxy, configure também a lista de proxies confiáveis da CDN no seu proxy. Por padrão a contagem ignora IP informado por cabeçalho.
- Deixe a emissão e a renovação HTTPS com o proxy. A validação da aplicação estabelece TLS com o IP público já checado, usando SNI e certificado do domínio e sem seguir redirects. A aplicação usa a resposta da rota de verificação para distinguir esta instalação de outro serviço.

## Reversão

Escolha **Padrão** no grupo ou **Pausar** no domínio para fazer os próximos envios usarem o host padrão. Pausar mantém o domínio cadastrado e preserva os códigos publicados. Mantenha DNS, certificado e rota pública do host antigo enquanto precisar atender esses links. Se remover DNS ou proxy, os links que já foram publicados naquele endereço deixam de chegar à aplicação.

As tabelas de domínios e associações de hosts e a coluna do grupo são aditivas. Para voltar à versão anterior, preserve uma cópia da pasta de dados. O código anterior consegue continuar atendendo os redirecionamentos com as tabelas originais. Mantenha a allowlist de rotas públicas no proxy antes de apontar os domínios para a versão anterior, pois ela não aplica o novo isolamento. Restaure um backup prévio somente se aceitar perder os dados registrados depois da cópia.
