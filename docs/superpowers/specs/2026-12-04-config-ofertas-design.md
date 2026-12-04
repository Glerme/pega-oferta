# Configuração de ofertas

## Por quê
Ofertas copiadas de outros canais trazem o nome desses canais no título/texto. E ofertas sem imagem saem no WhatsApp sem prévia.

## O que
Botão "Configuração de ofertas" na tela Ofertas abre a `Gaveta` com:
- **Palavras bloqueadas** (`palavras_bloqueadas: string`, uma por linha).
- **Substituto** (`substituto_palavras: string`, um texto para todas; vazio = apaga).
- **Bloquear envio sem imagem** (`bloquear_sem_imagem: boolean`, padrão false).

## Regras
- Filtro na mensagem inteira já formatada, no servidor, em todo ponto de envio. Literal, sem diferenciar maiúsculas. Limpa espaços duplicados resultantes.
- Com `bloquear_sem_imagem`, oferta sem `imagem_url` não é enviada: status bloqueado, motivo "sem imagem, sairia sem prévia no WhatsApp".
- Persistência: `configuracoes` via `getConfigOperacao`/`salvarConfigOperacao` e `PATCH /api/config`.

## Abordagens
- Escolhida: filtro na hora do envio (servidor). Pega ofertas antigas e texto do template.
- Descartada: limpar no cadastro da oferta. Não pega ofertas existentes nem o template.

## Não-objetivos
Substituto por palavra, regex, filtro no preview do editor.
