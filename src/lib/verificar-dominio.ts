import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { BlockList } from "node:net";
import { ipPrivado } from "./rede-segura";

export const CAMINHO_VERIFICACAO = "/l/verificar";
export const prefixoTxt = "_pega-oferta.";

export type VerificacaoDominio = {
  controle: "pendente" | "ok" | "erro";
  dns: "pendente" | "ok" | "erro";
  https: "pendente" | "ok" | "erro";
  detalhe: string;
};

export const VERIFICACAO_PENDENTE: VerificacaoDominio = {
  controle: "pendente", dns: "pendente", https: "pendente", detalhe: "",
};

export const provaDns = (token: string) => `pega-oferta=${token}`;

const ipv4Especial = new BlockList();
ipv4Especial.addSubnet("192.88.99.0", 24, "ipv4");
const ipv6Global = new BlockList();
ipv6Global.addSubnet("2000::", 3, "ipv6");
const ipv6Especial = new BlockList();
ipv6Especial.addSubnet("2001::", 23, "ipv6");
ipv6Especial.addSubnet("2002::", 16, "ipv6");
ipv6Especial.addSubnet("3fff::", 20, "ipv6");

export function ipDeDominioPublico(ip: string): boolean {
  if (ipPrivado(ip)) return false;
  if (!ip.includes(":")) return !ipv4Especial.check(ip, "ipv4");
  return ipv6Global.check(ip, "ipv6") && !ipv6Especial.check(ip, "ipv6");
}

type Endereco = { ip: string; familia: 4 | 6 };

function conferirHttps(host: string, { ip, familia }: Endereco, token: string): Promise<boolean> {
  return new Promise((resolve) => {
    const esperado = Buffer.from(provaDns(token));
    // Conecta ao IP já verificado, com SNI e certificado do domínio original. Não resolve
    // novamente, não usa proxy do ambiente, não segue redirects e limita corpo e tempo.
    const req = request({
      hostname: ip,
      family: familia,
      servername: host,
      port: 443,
      path: CAMINHO_VERIFICACAO,
      headers: { Host: host, Accept: "text/plain" },
      agent: false,
      rejectUnauthorized: true,
      signal: AbortSignal.timeout(5000),
    }, (res) => {
      if (res.statusCode !== 200) {
        res.destroy();
        resolve(false);
        return;
      }
      const partes: Buffer[] = [];
      let tamanho = 0;
      res.on("data", (parte: Buffer) => {
        tamanho += parte.length;
        if (tamanho > esperado.length) {
          resolve(false);
          res.destroy();
        } else partes.push(parte);
      });
      res.on("error", () => resolve(false));
      res.on("aborted", () => resolve(false));
      res.on("end", () => resolve(Buffer.concat(partes).equals(esperado)));
    });
    req.on("error", () => resolve(false));
    req.end();
  });
}

type DependenciasVerificacao = {
  resolver: Pick<Resolver, "resolveTxt" | "resolve4" | "resolve6">;
  conferir?: typeof conferirHttps;
};

export async function verificarDominio(
  host: string, token: string,
  { resolver, conferir = conferirHttps }: DependenciasVerificacao = {
    resolver: new Resolver({ timeout: 1800, tries: 1 }),
  }
): Promise<VerificacaoDominio> {
  const resultado = { ...VERIFICACAO_PENDENTE };
  try {
    const txt = await resolver.resolveTxt(prefixoTxt + host);
    if (!txt.some((partes) => partes.join("") === provaDns(token))) throw new Error();
    resultado.controle = "ok";
  } catch {
    return { ...resultado, controle: "erro", detalhe: "O registro TXT ainda não confirma o controle do domínio." };
  }

  let enderecos: Endereco[];
  const semRegistro = (e: NodeJS.ErrnoException) => {
    if (e.code === "ENODATA" || e.code === "ENOTFOUND") return [];
    throw e;
  };
  try {
    const [v4, v6] = await Promise.all([
      resolver.resolve4(host).catch(semRegistro),
      resolver.resolve6(host).catch(semRegistro),
    ]);
    enderecos = Array.from(new Set(v4), (ip): Endereco => ({ ip, familia: 4 }));
    enderecos.push(...Array.from(new Set(v6), (ip): Endereco => ({ ip, familia: 6 })));
    if (!enderecos.length || enderecos.length > 16 || enderecos.some(({ ip }) => !ipDeDominioPublico(ip))) throw new Error();
    resultado.dns = "ok";
  } catch {
    return { ...resultado, dns: "erro", detalhe: "O domínio precisa resolver somente para endereços IP públicos." };
  }

  const respostas = await Promise.all(enderecos.map((ip) => conferir(host, ip, token)));
  return respostas.every(Boolean)
    ? { ...resultado, https: "ok", detalhe: "Controle, DNS e HTTPS confirmados." }
    : { ...resultado, https: "erro", detalhe: "Confira o certificado, o host e o encaminhamento de /l/verificar no proxy." };
}
