import {
  CABLE_CATALOG,
  DEVICE_CATALOG,
  type FirewallRule,
  type NetworkDevice,
  type NetworkLink,
  type NetworkTopologyPayload,
} from './types';

export interface TraceHop {
  deviceId: string;
  deviceName: string;
  status: 'ok' | 'warn' | 'blocked';
  detail: string;
  matchedRule?: FirewallRule;
}

export interface PacketTraceResult {
  reachable: boolean;
  pathDeviceIds: string[];
  pathLinkIds: string[];
  hops: TraceHop[];
  summary: string;
}

function normalizeServiceMatch(ruleService: string, probeService: string): boolean {
  const rs = (ruleService || 'any').toLowerCase();
  if (rs === 'any' || rs.includes('any') || rs === '*') return true;
  const ps = (probeService || '').toLowerCase().trim();
  if (!ps) return true;
  const probeTokens = ps.split(/[\s/,]+/).filter(Boolean);
  return probeTokens.some((tok) => rs.includes(tok));
}

function ipMatchesHint(targetIp: string, cidrOrAny: string, zoneHint: string): boolean {
  const crit = (cidrOrAny || 'any').toLowerCase().trim();
  if (!crit || crit === 'any' || crit === '0.0.0.0/0' || crit === '*') return true;
  if (zoneHint && crit.includes(zoneHint.toLowerCase())) return true;
  const cleanIp = (targetIp || '').split('/')[0].trim();
  if (!cleanIp) return false;
  if (crit === cleanIp || crit === `${cleanIp}/32`) return true;
  // Compare first 3 octets as quick /24 CIDR heuristic or prefix match for /16
  const ipParts = cleanIp.split('.');
  const critIp = crit.split('/')[0];
  const maskBits = Number(crit.split('/')[1] || 32);
  const critParts = critIp.split('.');
  if (ipParts.length === 4 && critParts.length === 4) {
    if (maskBits <= 16) {
      return ipParts[0] === critParts[0] && ipParts[1] === critParts[1];
    }
    if (maskBits <= 24) {
      return ipParts[0] === critParts[0] && ipParts[1] === critParts[1] && ipParts[2] === critParts[2];
    }
  }
  return false;
}

/**
 * Simulates an L2/L3 + Firewall ACL packet trace between two devices on the topology canvas.
 */
export function simulatePacketTrace(
  payload: NetworkTopologyPayload,
  srcId: string,
  dstId: string,
  probeService = 'HTTPS/443'
): PacketTraceResult {
  const deviceMap = new Map<string, NetworkDevice>(
    payload.devices.map((d) => [d.id, d])
  );
  const src = deviceMap.get(srcId);
  const dst = deviceMap.get(dstId);
  if (!src || !dst) {
    return {
      reachable: false,
      pathDeviceIds: [],
      pathLinkIds: [],
      hops: [],
      summary: 'Select valid Source and Destination devices.',
    };
  }
  if (srcId === dstId) {
    return {
      reachable: true,
      pathDeviceIds: [srcId],
      pathLinkIds: [],
      hops: [{ deviceId: srcId, deviceName: src.name, status: 'ok', detail: 'Loopback self-reachability OK' }],
      summary: `${src.name} loopback probe succeeded.`,
    };
  }

  // Build adjacency list including link status check
  const adj = new Map<string, { nextId: string; link: NetworkLink }[]>();
  for (const l of payload.links) {
    if (!adj.has(l.fromDeviceId)) adj.set(l.fromDeviceId, []);
    if (!adj.has(l.toDeviceId)) adj.set(l.toDeviceId, []);
    adj.get(l.fromDeviceId)!.push({ nextId: l.toDeviceId, link: l });
    adj.get(l.toDeviceId)!.push({ nextId: l.fromDeviceId, link: l });
  }

  // BFS preferring UP links first
  const visited = new Set<string>([srcId]);
  const parent = new Map<string, { prevId: string; link: NetworkLink }>();
  const queue: string[] = [srcId];
  let found = false;

  while (queue.length > 0 && !found) {
    const cur = queue.shift()!;
    const neighbors = (adj.get(cur) ?? []).sort((a, b) =>
      a.link.status === b.link.status ? 0 : a.link.status === 'up' ? -1 : 1
    );
    for (const edge of neighbors) {
      if (visited.has(edge.nextId)) continue;
      visited.add(edge.nextId);
      parent.set(edge.nextId, { prevId: cur, link: edge.link });
      if (edge.nextId === dstId) {
        found = true;
        break;
      }
      queue.push(edge.nextId);
    }
  }

  if (!found) {
    return {
      reachable: false,
      pathDeviceIds: [srcId],
      pathLinkIds: [],
      hops: [
        {
          deviceId: srcId,
          deviceName: src.name,
          status: 'blocked',
          detail: `No physical or logical route found from ${src.name} to ${dst.name}.`,
        },
      ],
      summary: `Unreachable: no link path connects ${src.name} to ${dst.name}.`,
    };
  }

  const pathDeviceIds: string[] = [];
  const pathLinkIds: string[] = [];
  let cursor: string | undefined = dstId;
  while (cursor) {
    pathDeviceIds.unshift(cursor);
    const p = parent.get(cursor);
    if (p) {
      pathLinkIds.unshift(p.link.id);
      cursor = p.prevId;
    } else {
      cursor = undefined;
    }
  }

  const hops: TraceHop[] = [];
  let reachable = true;
  let failureReason = '';

  for (let i = 0; i < pathDeviceIds.length; i++) {
    const dev = deviceMap.get(pathDeviceIds[i])!;
    const incomingLink = i > 0 ? payload.links.find((l) => l.id === pathLinkIds[i - 1]) : undefined;

    if (incomingLink && incomingLink.status === 'down') {
      reachable = false;
      failureReason = `Link ${incomingLink.fromPort} ↔ ${incomingLink.toPort} is administratively DOWN.`;
      hops.push({
        deviceId: dev.id,
        deviceName: dev.name,
        status: 'blocked',
        detail: failureReason,
      });
      break;
    }

    // Check firewall rules when traversing a firewall / NGFW
    if (dev.type === 'firewall' || dev.type === 'ngfw') {
      const enabledRules = [...dev.firewallRules]
        .filter((r) => r.enabled)
        .sort((a, b) => a.order - b.order);

      const matched = enabledRules.find(
        (r) =>
          ipMatchesHint(src.mgmtIp, r.src, src.zone) &&
          ipMatchesHint(dst.mgmtIp, r.dst, dst.zone) &&
          normalizeServiceMatch(r.service, probeService)
      );

      if (matched) {
        if (matched.action === 'DENY' || matched.action === 'DROP') {
          reachable = false;
          failureReason = `Blocked at ${dev.name} by Rule #${matched.order} "${matched.name}" (${matched.action} ${matched.direction} · ${matched.service})`;
          hops.push({
            deviceId: dev.id,
            deviceName: dev.name,
            status: 'blocked',
            detail: failureReason,
            matchedRule: matched,
          });
          break;
        }
        const natNote = matched.nat && matched.nat !== 'NONE' ? ` + ${matched.nat}` : '';
        hops.push({
          deviceId: dev.id,
          deviceName: dev.name,
          status: 'ok',
          detail: `Permitted by Rule #${matched.order} "${matched.name}" (${matched.direction}${natNote})`,
          matchedRule: matched,
        });
      } else {
        hops.push({
          deviceId: dev.id,
          deviceName: dev.name,
          status: 'warn',
          detail: `No explicit ACL matched ${probeService} (${src.mgmtIp} → ${dst.mgmtIp}); check implicit policy on ${dev.name}.`,
        });
      }
    } else {
      const linkTxt = incomingLink
        ? `via ${incomingLink.speed || incomingLink.cableType} (${incomingLink.vlanTag || incomingLink.toPort})`
        : `Originating ${probeService} from ${src.mgmtIp || src.zone}`;
      hops.push({
        deviceId: dev.id,
        deviceName: dev.name,
        status: 'ok',
        detail: linkTxt,
      });
    }
  }

  return {
    reachable,
    pathDeviceIds,
    pathLinkIds,
    hops,
    summary: reachable
      ? `SUCCESS: ${probeService} permitted from ${src.name} (${src.mgmtIp || src.zone}) → ${dst.name} (${dst.mgmtIp || dst.zone}) across ${hops.length} hops.`
      : failureReason,
  };
}

export interface CidrSummary {
  valid: boolean;
  network: string;
  broadcast: string;
  netmask: string;
  firstUsable: string;
  lastUsable: string;
  usableCount: number;
}

export function computeCidrInfo(input: string): CidrSummary {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(
    (input || '').trim()
  );
  if (!m) {
    return { valid: false, network: '-', broadcast: '-', netmask: '-', firstUsable: '-', lastUsable: '-', usableCount: 0 };
  }
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (octets.some((o) => o < 0 || o > 255) || prefix < 0 || prefix > 32) {
    return { valid: false, network: '-', broadcast: '-', netmask: '-', firstUsable: '-', lastUsable: '-', usableCount: 0 };
  }
  const ipNum =
    ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
  const maskNum = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const netNum = (ipNum & maskNum) >>> 0;
  const bcastNum = (netNum | (~maskNum >>> 0)) >>> 0;
  const totalAddrs = Math.pow(2, 32 - prefix);
  const usableCount = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.max(0, totalAddrs - 2);

  const fmt = (n: number) =>
    `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;

  return {
    valid: true,
    network: fmt(netNum),
    broadcast: fmt(bcastNum),
    netmask: fmt(maskNum),
    firstUsable: prefix >= 31 ? fmt(netNum) : fmt((netNum + 1) >>> 0),
    lastUsable: prefix >= 31 ? fmt(bcastNum) : fmt((bcastNum - 1) >>> 0),
    usableCount,
  };
}

export function serializeNetworkToMarkdown(payload: NetworkTopologyPayload): string {
  const lines: string[] = [`# ${payload.title || 'Network & Firewall Runbook'}`, ''];

  lines.push('## Device Inventory');
  lines.push('| Device | Type | Model | Mgmt IP | Zone | Gateway |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const d of payload.devices) {
    lines.push(
      `| ${d.name} | ${d.type.toUpperCase()} | ${d.model} | ${d.mgmtIp || '-'} | ${d.zone || '-'} | ${d.gateway || '-'} |`
    );
  }

  const fwDevices = payload.devices.filter((d) => d.firewallRules.length > 0);
  for (const fw of fwDevices) {
    lines.push('');
    lines.push(`## Firewall Policies · ${fw.name}`);
    lines.push('| # | Rule Name | Direction | Action | Source | Destination | Service | NAT |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of fw.firewallRules) {
      lines.push(
        `| ${r.order} | ${r.name}${r.enabled ? '' : ' (Disabled)'} | ${r.direction} | ${r.action} | ${r.src} | ${r.dst} | ${r.service} | ${r.nat || 'NONE'} |`
      );
    }
  }

  const vlanDevices = payload.devices.filter((d) => d.vlans.length > 0);
  if (vlanDevices.length > 0) {
    lines.push('');
    lines.push('## VLAN Allocations');
    lines.push('| Device | VLAN ID | Name | Subnet | Gateway | DHCP |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const vd of vlanDevices) {
      for (const v of vd.vlans) {
        lines.push(
          `| ${vd.name} | ${v.vlanId} | ${v.name} | ${v.subnet} | ${v.gateway} | ${v.dhcp ? 'Yes' : 'No'} |`
        );
      }
    }
  }

  if (payload.links.length > 0) {
    const dMap = new Map(payload.devices.map((d) => [d.id, d]));
    lines.push('');
    lines.push('## Cabling & Links');
    lines.push('| Source | Dest | Cable | Speed | VLAN / Tag | Status |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const l of payload.links) {
      const a = dMap.get(l.fromDeviceId);
      const b = dMap.get(l.toDeviceId);
      lines.push(
        `| ${a?.name || '?'}:${l.fromPort} | ${b?.name || '?'}:${l.toPort} | ${l.cableType} | ${l.speed} | ${l.vlanTag || '-'} | ${l.status.toUpperCase()} |`
      );
    }
  }

  return lines.join('\n');
}

function escapeXml(str: string): string {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildNetworkSvgString(payload: NetworkTopologyPayload): string {
  const pad = 48;
  const maxX = Math.max(820, ...payload.devices.map((d) => d.x + 150), ...payload.zones.map((z) => z.x + z.w));
  const maxY = Math.max(480, ...payload.devices.map((d) => d.y + 110), ...payload.zones.map((z) => z.y + z.h));
  const w = Math.round(maxX + pad);
  const h = Math.round(maxY + pad);

  const zonesXml = payload.showZones
    ? payload.zones
        .map(
          (z) => `<g>
  <rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="14" fill="${escapeXml(z.color)}" fill-opacity="0.07" stroke="${escapeXml(z.color)}" stroke-width="1.5" stroke-dasharray="6 4" />
  <text x="${z.x + 12}" y="${z.y + 18}" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${escapeXml(z.color)}">${escapeXml(z.name)} (${escapeXml(z.cidr)})</text>
</g>`
        )
        .join('\n')
    : '';

  const dMap = new Map(payload.devices.map((d) => [d.id, d]));
  const linksXml = payload.links
    .map((l) => {
      const a = dMap.get(l.fromDeviceId);
      const b = dMap.get(l.toDeviceId);
      if (!a || !b) return '';
      const x1 = a.x + 56;
      const y1 = a.y + 34;
      const x2 = b.x + 56;
      const y2 = b.y + 34;
      const meta = CABLE_CATALOG.find((c) => c.type === l.cableType) ?? CABLE_CATALOG[0];
      const stroke = l.status === 'down' ? '#ef4444' : meta.color;
      const dash = meta.dashed || l.status === 'down' ? 'stroke-dasharray="6 4"' : '';
      return `<g>
  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="2.5" ${dash} />
  <text x="${Math.round((x1 + x2) / 2)}" y="${Math.round((y1 + y2) / 2 - 5)}" text-anchor="middle" font-family="monospace" font-size="10" fill="#475569">${escapeXml(l.speed || l.cableType)}</text>
</g>`;
    })
    .join('\n');

  const devsXml = payload.devices
    .map((d) => {
      const meta = DEVICE_CATALOG.find((c) => c.type === d.type) ?? DEVICE_CATALOG[0];
      return `<g>
  <rect x="${d.x}" y="${d.y}" width="112" height="68" rx="10" fill="#ffffff" stroke="${meta.color}" stroke-width="2" />
  <text x="${d.x + 56}" y="${d.y + 24}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${meta.color}">${escapeXml(meta.short)}</text>
  <text x="${d.x + 56}" y="${d.y + 42}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#0f172a">${escapeXml(d.name)}</text>
  <text x="${d.x + 56}" y="${d.y + 57}" text-anchor="middle" font-family="monospace" font-size="9.5" fill="#64748b">${escapeXml(d.mgmtIp || d.zone)}</text>
</g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#f8fafc" />
  ${zonesXml}
  ${linksXml}
  ${devsXml}
</svg>`;
}
