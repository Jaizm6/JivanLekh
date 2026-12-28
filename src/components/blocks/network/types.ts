export type NetworkDeviceType =
  | 'ngfw'
  | 'firewall'
  | 'router'
  | 'core_switch'
  | 'switch'
  | 'ap'
  | 'server'
  | 'pc'
  | 'phone'
  | 'cloud'
  | 'vpn';

export type CableType =
  | 'copper'
  | 'crossover'
  | 'fiber'
  | 'wan'
  | 'wireless'
  | 'vpn';

export interface NetworkInterface {
  id: string;
  name: string;
  ip: string;
  cidr: number;
  mode: 'routed' | 'access' | 'trunk';
  vlanId?: number;
  allowedVlans?: string;
  status: 'up' | 'down';
  description?: string;
}

export interface FirewallRule {
  id: string;
  order: number;
  enabled: boolean;
  name: string;
  direction: string;
  action: 'ALLOW' | 'DENY' | 'DROP';
  src: string;
  dst: string;
  service: string;
  nat?: 'NONE' | 'SNAT' | 'DNAT' | 'MASQ';
  log?: boolean;
  notes?: string;
}

export interface VlanEntry {
  id: string;
  vlanId: number;
  name: string;
  subnet: string;
  gateway: string;
  dhcp?: boolean;
}

export interface WifiSsid {
  id: string;
  ssid: string;
  security: 'WPA3-Enterprise' | 'WPA2-PSK' | 'WPA3-SAE' | 'Open+Captive';
  vlanId: number;
  band: 'Dual/Tri' | '5GHz' | '6GHz' | '2.4GHz';
}

export interface NetworkDevice {
  id: string;
  type: NetworkDeviceType;
  name: string;
  model: string;
  x: number;
  y: number;
  mgmtIp: string;
  gateway: string;
  zone: string;
  notes: string;
  interfaces: NetworkInterface[];
  firewallRules: FirewallRule[];
  vlans: VlanEntry[];
  ssids: WifiSsid[];
}

export interface NetworkLink {
  id: string;
  fromDeviceId: string;
  fromPort: string;
  toDeviceId: string;
  toPort: string;
  cableType: CableType;
  speed: string;
  vlanTag?: string;
  status: 'up' | 'down';
  label?: string;
}

export interface SecurityZone {
  id: string;
  name: string;
  cidr: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NetworkTopologyPayload {
  version: 1;
  title: string;
  gridSnap: boolean;
  showZones: boolean;
  showPortLabels: boolean;
  showIpLabels: boolean;
  inlineZen?: boolean;
  zones: SecurityZone[];
  devices: NetworkDevice[];
  links: NetworkLink[];
}

export const DEVICE_CATALOG: {
  type: NetworkDeviceType;
  label: string;
  short: string;
  defaultModel: string;
  defaultZone: string;
  color: string;
}[] = [
  { type: 'ngfw', label: 'NGFW Firewall', short: 'NGFW', defaultModel: 'FortiGate / Palo Alto / Sophos', defaultZone: 'PERIMETER', color: '#dc2626' },
  { type: 'firewall', label: 'Firewall', short: 'FW', defaultModel: 'Cisco ASA / pfSense', defaultZone: 'PERIMETER', color: '#ea580c' },
  { type: 'router', label: 'Router', short: 'RTR', defaultModel: 'Cisco ISR 4331', defaultZone: 'WAN', color: '#2563eb' },
  { type: 'core_switch', label: 'Core L3 Switch', short: 'L3-SW', defaultModel: 'Catalyst 9300 Core', defaultZone: 'CORE', color: '#0284c7' },
  { type: 'switch', label: 'Access Switch', short: 'SW', defaultModel: 'Catalyst 2960-X 48P', defaultZone: 'LAN', color: '#0d9488' },
  { type: 'ap', label: 'Wi-Fi AP', short: 'AP', defaultModel: 'Cisco / UniFi Wi-Fi 6E', defaultZone: 'WLAN', color: '#7c3aed' },
  { type: 'server', label: 'Server / VM', short: 'SRV', defaultModel: 'Linux / Hypervisor', defaultZone: 'SERVERS', color: '#059669' },
  { type: 'pc', label: 'Workstation', short: 'PC', defaultModel: 'Corp Endpoint', defaultZone: 'LAN', color: '#475569' },
  { type: 'phone', label: 'IP Phone / CCTV', short: 'VOIP', defaultModel: 'PoE Endpoint', defaultZone: 'VOICE', color: '#0f766e' },
  { type: 'cloud', label: 'ISP / Internet', short: 'ISP', defaultModel: 'Fiber WAN / Dual-Homed', defaultZone: 'UNTRUST', color: '#64748b' },
  { type: 'vpn', label: 'VPN Gateway', short: 'VPN', defaultModel: 'IPsec / WireGuard Conc.', defaultZone: 'VPN', color: '#9333ea' },
];

export const CABLE_CATALOG: {
  type: CableType;
  label: string;
  color: string;
  defaultSpeed: string;
  dashed?: boolean;
}[] = [
  { type: 'copper', label: 'Copper Straight', color: '#16a34a', defaultSpeed: '1G' },
  { type: 'crossover', label: 'Copper Crossover', color: '#22c55e', defaultSpeed: '1G', dashed: true },
  { type: 'fiber', label: 'Fiber Optic', color: '#f59e0b', defaultSpeed: '10G SFP+' },
  { type: 'wan', label: 'WAN / Serial', color: '#dc2626', defaultSpeed: '500M ISP' },
  { type: 'wireless', label: 'Wireless Link', color: '#8b5cf6', defaultSpeed: 'Wi-Fi 6', dashed: true },
  { type: 'vpn', label: 'IPsec VPN Tunnel', color: '#0284c7', defaultSpeed: 'IPsec AES-256', dashed: true },
];

export function makeNetId(prefix = 'net'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDeviceDefaults(
  type: NetworkDeviceType,
  x: number,
  y: number,
  indexHint = 1
): NetworkDevice {
  const meta = DEVICE_CATALOG.find((d) => d.type === type) ?? DEVICE_CATALOG[0];
  const isFw = type === 'ngfw' || type === 'firewall';
  const isSwitch = type === 'switch' || type === 'core_switch';
  const baseName = `${meta.short}-${String(indexHint).padStart(2, '0')}`;

  const interfaces: NetworkInterface[] = isFw
    ? [
        { id: makeNetId('if'), name: 'WAN1', ip: '203.0.113.2', cidr: 29, mode: 'routed', status: 'up', description: 'Primary ISP' },
        { id: makeNetId('if'), name: 'LAN', ip: '10.10.0.1', cidr: 24, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up', description: 'Internal Trunk' },
        { id: makeNetId('if'), name: 'DMZ', ip: '172.16.50.1', cidr: 24, mode: 'routed', status: 'up', description: 'DMZ Servers' },
      ]
    : type === 'router'
      ? [
          { id: makeNetId('if'), name: 'Gi0/0/0', ip: '203.0.113.10', cidr: 30, mode: 'routed', status: 'up', description: 'Uplink' },
          { id: makeNetId('if'), name: 'Gi0/0/1', ip: '10.10.1.1', cidr: 24, mode: 'routed', status: 'up', description: 'Inside' },
        ]
      : isSwitch
        ? [
            { id: makeNetId('if'), name: 'Gi1/0/1', ip: '', cidr: 24, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up', description: 'Uplink Trunk' },
            { id: makeNetId('if'), name: 'Gi1/0/2', ip: '', cidr: 24, mode: 'access', vlanId: 10, status: 'up', description: 'Corp Access' },
          ]
        : [
            { id: makeNetId('if'), name: 'eth0', ip: `10.10.10.${10 + indexHint}`, cidr: 24, mode: 'access', vlanId: 10, status: 'up' },
          ];

  const firewallRules: FirewallRule[] = isFw
    ? [
        {
          id: makeNetId('fw'),
          order: 1,
          enabled: true,
          name: 'Allow Corp Internet HTTPS',
          direction: 'LAN -> WAN',
          action: 'ALLOW',
          src: '10.10.10.0/24',
          dst: 'Any',
          service: 'HTTPS/443, HTTP/80, DNS/53',
          nat: 'MASQ',
          log: true,
        },
        {
          id: makeNetId('fw'),
          order: 2,
          enabled: true,
          name: 'Block Guest to Corp LAN',
          direction: 'GUEST -> LAN',
          action: 'DENY',
          src: '10.10.30.0/24',
          dst: '10.10.10.0/24',
          service: 'Any',
          nat: 'NONE',
          log: true,
        },
      ]
    : [];

  const vlans: VlanEntry[] =
    isSwitch || isFw
      ? [
          { id: makeNetId('vl'), vlanId: 10, name: 'CORP_DATA', subnet: '10.10.10.0/24', gateway: '10.10.10.1', dhcp: true },
          { id: makeNetId('vl'), vlanId: 99, name: 'MGMT', subnet: '10.10.99.0/24', gateway: '10.10.99.1', dhcp: false },
        ]
      : [];

  const ssids: WifiSsid[] =
    type === 'ap'
      ? [
          { id: makeNetId('wl'), ssid: 'Corp-Secure', security: 'WPA3-Enterprise', vlanId: 10, band: 'Dual/Tri' },
          { id: makeNetId('wl'), ssid: 'Corp-Guest', security: 'Open+Captive', vlanId: 30, band: '5GHz' },
        ]
      : [];

  return {
    id: makeNetId('dev'),
    type,
    name: baseName,
    model: meta.defaultModel,
    x: Math.round(x),
    y: Math.round(y),
    mgmtIp: isFw ? '10.10.99.1' : type === 'cloud' ? 'ISP-DHCP/Static' : `10.10.99.${10 + indexHint}`,
    gateway: type === 'cloud' ? '' : '10.10.99.1',
    zone: meta.defaultZone,
    notes: '',
    interfaces,
    firewallRules,
    vlans,
    ssids,
  };
}
