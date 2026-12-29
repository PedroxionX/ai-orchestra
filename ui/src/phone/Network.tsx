// A network on a phone: its machines and all that is known of each one. It is only seen; it doesn't connect or run anything.
import { Monitor } from "lucide-react";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { iconNamed } from "@/lib/look";
import type { Project } from "@/lib/project";
import { ASSIGNED, brief, lasting, listed, Net, share, since, size, WIRES } from "@/network/facts";
import type { NetworkMachine } from "@/types/NetworkMachine";

export function Network({ project }: { project: Project }) {
  const core = useCore();
  const { data: view, error } = useLoaded(() => core.network(), "network", [core, project]);
  if (error) return <p className="text-error" role="alert">{error}</p>;
  if (!view) return null;
  const net = new Net(view);
  const { lan } = net;
  return (
    <>
      <p className="phone-note mt-0!"><Monitor aria-hidden /><span><b>Desde aquí solo se ve</b> Comprobar, correr y anotar cambios se hace en la computadora.</span></p>
      {(["home", "out"] as const).map((place) => {
        const all = view.network.machines.filter((m) => m.place === place);
        return all.length > 0 && <section key={place} className="phone-shelf"><h2>{place === "home" ? "Casa" : "Afuera"}</h2>{all.map((m) => <Machine key={m.id} net={net} m={m} />)}</section>;
      })}
      <section className="phone-shelf">
        <h2>La red</h2>
        <Facts rows={[["Red", lan.range], ["Salida", lan.gateway], ["DNS", lan.dns], ["Internet", lan.internet?.ip], ["VPN", lan.vpn?.name]]} />
      </section>
    </>
  );
}

function Machine({ net, m }: { net: Net; m: NetworkMachine }) {
  const Icon = iconNamed(net.kind(m).icon);
  const sign = net.sign(m);
  const State = iconNamed(sign.icon);
  const now = net.doing(m.id);
  const [f, disk, read] = [net.facts(m.id), net.fullest(m.id), net.reading(m.id)?.read];
  return (
    <details className="phone-machine">
      <summary className="phone-row"><Icon /><span className="min-w-0 flex-1"><b>{m.id}</b><small className="font-mono">{m.address ?? (net.foreign(m) ? "Sin IP fija" : "IP: no se sabe")}</small>
        <small data-tone={sign.tone || undefined}><State className="size-3.5 shrink-0" />{sign.text}</small></span></summary>
      <Facts rows={[
        ["Es", m.model],
        ...now.map((s): Line => [net.service(s.service).name, `${since(s.from)}. ${s.everyone || s.users.length ? `Lo usa ${net.usersText(s).replace("Toda", "toda")}` : net.usersText(s)}`]),
        !now.length && ["Qué hace", "Sin servicio anotado"],
        ["Asignada", m.assigned && ASSIGNED[m.assigned][1]], ["Conexión", m.wire && WIRES[m.wire][1]], ["MAC", net.mac(m)],
        ["VPN", f?.vpn], ["Puertos", f?.ports && (listed(f.ports.map((p) => `${p.port}${p.name ? ` (${p.name})` : ""}`)) || "Ninguno")], ["Sistema", f?.os],
        ["Disco", disk && `${share(disk)} %, ${size(disk.used)} de ${size(disk.total)}`], ["Memoria", f?.memory && `${share(f.memory)} %, ${size(f.memory.used)} de ${size(f.memory.total)}`],
        ["Encendido", f?.up !== null && f?.up !== undefined && lasting(f.up)], ["Se leyó", read && brief(read)],
      ]} />
    </details>
  );
}

type Line = [name: string, value: string | number | null | undefined | false] | false;
/** Only what is known. */
const Facts = ({ rows }: { rows: Line[] }) => (
  <dl className="phone-facts">{rows.map((r) => r && r[1] !== null && r[1] !== undefined && r[1] !== false && r[1] !== "" && <div key={r[0]}><dt>{r[0]}</dt><dd>{r[1]}</dd></div>)}</dl>
);
