import type { ReactNode } from "react";
import { ChevronDown, CircleHelp } from "lucide-react";

const cod = "break-all rounded bg-rebaixo px-1 py-0.5 text-[13px] text-tinta";

function Passo({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <li className="min-w-0 border-t border-linha pt-4 first:border-t-0 first:pt-0">
      <h3 className="flex items-start gap-2 text-sm font-bold text-tinta">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-fogo-suave text-xs text-fogo">{n}</span>
        <span className="pt-0.5">{titulo}</span>
      </h3>
      <div className="mt-2 space-y-2 pl-8 text-sm leading-relaxed text-tinta-2">{children}</div>
    </li>
  );
}

// Só exemplos fixos: os valores reais de cada domínio ficam no cartão dele, fora do guia.
const painel = "painel.exemplo.com.br";
const host = "links.meudominio.com.br";
const ip = "203.0.113.10";
const txt = "pega-oferta=código-do-seu-cartão";

/** Guia recolhido por padrão, igual para todo mundo; os valores reais estão no cartão de cada domínio. */
export function GuiaDominios() {
  return (
    <details className="caixa group mb-5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-semibold text-tinta sm:px-5 [&::-webkit-details-marker]:hidden">
        <CircleHelp className="h-4 w-4 text-fogo" aria-hidden="true" />
        <span className="flex-1">Como configurar um domínio, passo a passo</span>
        <ChevronDown className="h-4 w-4 text-tinta-3 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="space-y-4 px-4 pb-5 pt-2 sm:px-5">
        <Passo n={1} titulo="Adicione o domínio aqui">
          <p>Os endereços deste guia (<code className={cod}>meudominio.com.br</code>, <code className={cod}>painel.exemplo.com.br</code>, <code className={cod}>203.0.113.10</code>) são só exemplos. Os valores reais do seu domínio aparecem no cartão dele, abaixo.</p>
          <p>Clique em <strong>Adicionar domínio</strong> e digite o domínio ou subdomínio que você controla, como <code className={cod}>meudominio.com.br</code> ou <code className={cod}>links.meudominio.com.br</code>. Ele aparece abaixo como <strong>Pendente</strong>, com os valores para os próximos passos.</p>
        </Passo>
        <Passo n={2} titulo="No site onde você registrou o domínio (DNS), crie os registros">
          <p><strong>TXT</strong> (prova de que o domínio é seu), nome <code className={cod}>_pega-oferta.{host}</code> (alguns provedores só pedem <code className={cod}>_pega-oferta</code>) e valor <code className={cod}>{txt}</code>. Mantenha este registro, ele é conferido de novo a cada verificação. O valor real do TXT, o destino do CNAME e o IP estão no cartão do seu domínio.</p>
          <p><strong>Apontamento</strong>: se for subdomínio, crie um <strong>CNAME</strong> para <code className={cod}>{painel}</code>. Se for o domínio raiz (sem nada antes), crie um <strong>A</strong> para <code className={cod}>{ip}</code>.</p>
          <p>Se usar Cloudflare, deixe o registro só como DNS (nuvem cinza). A propagação pode levar de alguns minutos a algumas horas.</p>
        </Passo>
        <Passo n={3} titulo="Registro.br: como criar os registros">
          <p>Entre em <strong>registro.br</strong>, abra o domínio e vá em <strong>DNS → Editar zona</strong>. Se pedir, ative o DNS do Registro.br (modo avançado), o que pode levar algumas horas. Se o domínio usa outros servidores DNS (por exemplo, Cloudflare), crie os registros lá.</p>
          <p>Clique em <strong>Nova entrada</strong> e crie:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>TXT</strong>: Nome <code className={cod}>_pega-oferta</code> e valor <code className={cod}>{txt}</code>. O Registro.br completa o domínio sozinho, então não escreva o domínio no Nome.</li>
            <li><strong>Domínio raiz</strong>: entrada <strong>A</strong> com o Nome em branco e o valor <code className={cod}>{ip}</code>. O Registro.br não aceita CNAME no raiz.</li>
            <li><strong>Subdomínio</strong> (ex.: <code className={cod}>links</code>): entrada <strong>CNAME</strong> com Nome <code className={cod}>links</code> apontando para <code className={cod}>{painel}</code>. O <code className={cod}>www</code> é opcional, também por CNAME.</li>
          </ul>
          <p>Salve e espere a propagação (de minutos a horas). Depois cadastre o domínio no proxy/EasyPanel (próximo passo) e clique em <strong>Verificar agora</strong>.</p>
        </Passo>
        <Passo n={4} titulo="No EasyPanel, ligue o domínio ao serviço com HTTPS">
          <p>Abra o EasyPanel da sua VPS, entre no serviço <strong>apps_pega-oferta</strong> (projeto <em>apps</em>, serviço <em>pega-oferta</em>) e vá em <strong>Domínios → Adicionar domínio</strong>.</p>
          <p>Preencha o host do seu domínio (exemplo: <code className={cod}>{host}</code>), deixe <strong>HTTPS</strong> ligado, use o caminho (Path) <code className={cod}>/l/</code> e a porta <code className={cod}>3000</code>. Salve. O EasyPanel emite o certificado sozinho, mas só consegue depois que o DNS dos passos 2 e 3 estiver valendo.</p>
          <p>Com o caminho <code className={cod}>/l/</code>, esse domínio só responde aos links curtos. O próprio Pega Oferta também bloqueia qualquer outra rota nesses domínios, então o painel nunca fica aberto por eles.</p>
        </Passo>
        <Passo n={5} titulo="Clique em Verificar agora">
          <p>Cada etapa mostra <strong>Pendente</strong>, <strong>Confirmado</strong> ou <strong>Precisa de atenção</strong>. O domínio fica <strong>Ativo</strong> quando as três (Controle do domínio, Apontamento DNS e HTTPS) estão confirmadas. <strong>Indisponível</strong> quer dizer que a última verificação falhou. <strong>Pausado</strong> é o domínio que você pausou.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><em>O registro TXT ainda não confirma o controle do domínio</em>: o TXT do passo 2 ou 3 não existe ou ainda não propagou. Confira nome e valor.</li>
            <li><em>O domínio precisa resolver somente para endereços IP públicos</em>: falta o CNAME/A, ou há um registro que aponta para outro lugar. Remova os extras.</li>
            <li><em>Confira o certificado, o host e o encaminhamento de /l/verificar no proxy</em>: o passo 4 ainda não foi feito, o certificado não saiu ou o caminho não está em <code className={cod}>/l/</code>.</li>
          </ul>
          <p>Nada mudou depois de corrigir? Espere alguns minutos e clique de novo.</p>
        </Passo>
        <Passo n={6} titulo="Use o domínio em um grupo">
          <p>Em <strong>Meus Grupos → Configurar</strong>, escolha o domínio em <strong>Domínio dos links</strong> e salve. Só aparecem aqui os domínios <strong>Ativos</strong>. A prévia mostra como o link vai ficar.</p>
        </Passo>
        <Passo n={7} titulo="Pausar ou voltar ao padrão">
          <p>Para voltar ao padrão, escolha <strong>Padrão</strong> no grupo. Para parar de usar um domínio em todos os grupos, clique em <strong>Pausar</strong>. Os próximos envios passam a usar o domínio padrão.</p>
          <p>Os links já enviados continuam funcionando enquanto o DNS e o HTTPS do domínio antigo seguirem no ar. Por isso, não apague o registro DNS nem o domínio no EasyPanel enquanto houver links circulando.</p>
        </Passo>
      </ol>
    </details>
  );
}
