import {
  type NetworkTopologyPayload,
  makeNetId,
} from './types';

export interface NetworkTemplate {
  id: string;
  name: string;
  description: string;
  create: () => NetworkTopologyPayload;
}

export function createDefaultNetworkPayload(): NetworkTopologyPayload {
  return NETWORK_TEMPLATES[0].create();
}

export function parseNetworkPayload(raw: string): NetworkTopologyPayload {
  const trimmed = (raw || '').trim();
  if (!trimmed) return createDefaultNetworkPayload();
  try {
    const parsed = JSON.parse(trimmed) as Partial<NetworkTopologyPayload>;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.devices) && Array.isArray(parsed.links)) {
      return {
        version: 1,
        title: typeof parsed.title === 'string' ? parsed.title : 'Office Network & Firewall Topology',
        gridSnap: parsed.gridSnap !== false,
        showZones: parsed.showZones !== false,
        showPortLabels: parsed.showPortLabels !== false,
        showIpLabels: parsed.showIpLabels !== false,
        zones: Array.isArray(parsed.zones) ? parsed.zones : [],
        devices: parsed.devices,
        links: parsed.links,
      };
    }
  } catch {
    // fallback
  }
  return createDefaultNetworkPayload();
}

export const NETWORK_TEMPLATES: NetworkTemplate[] = [
  {
    id: 'branch-fw-vlan',
    name: 'Branch Office NGFW + VLANs',
    description: 'ISP → Perimeter NGFW Firewall → Core L3 Switch → Access Switch, Wi-Fi AP & DMZ Server',
    create: () => {
      const ispId = makeNetId('dev');
      const fwId = makeNetId('dev');
      const coreId = makeNetId('dev');
      const accId = makeNetId('dev');
      const apId = makeNetId('dev');
      const dmzSrvId = makeNetId('dev');
      const pcId = makeNetId('dev');

      return {
        version: 1,
        title: 'Branch Office · Firewall & VLAN Architecture',
        gridSnap: true,
        showZones: true,
        showPortLabels: true,
        showIpLabels: true,
        zones: [
          { id: makeNetId('zn'), name: 'UNTRUST / ISP', cidr: '203.0.113.0/29', color: '#64748b', x: 30, y: 30, w: 190, h: 170 },
          { id: makeNetId('zn'), name: 'DMZ ZONE', cidr: '172.16.50.0/24', color: '#f59e0b', x: 260, y: 245, w: 220, h: 165 },
          { id: makeNetId('zn'), name: 'CORP LAN + WLAN', cidr: '10.10.0.0/16', color: '#059669', x: 495, y: 30, w: 410, h: 380 },
        ],
        devices: [
          {
            id: ispId,
            type: 'cloud',
            name: 'ISP Fiber WAN',
            model: 'Primary DIA 500M',
            x: 65,
            y: 72,
            mgmtIp: '203.0.113.1/29',
            gateway: '',
            zone: 'UNTRUST',
            notes: 'Static WAN Block: 203.0.113.0/29 (GW .1)',
            interfaces: [
              { id: makeNetId('if'), name: 'Handoff', ip: '203.0.113.1', cidr: 29, mode: 'routed', status: 'up' },
            ],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: fwId,
            type: 'ngfw',
            name: 'FW-EDGE-01',
            model: 'FortiGate 100F / NGFW',
            x: 295,
            y: 72,
            mgmtIp: '10.10.99.1',
            gateway: '203.0.113.1',
            zone: 'PERIMETER',
            notes: 'Perimeter NGFW with IPS/AV, Inter-VLAN Inspection & WAN NAT',
            interfaces: [
              { id: makeNetId('if'), name: 'wan1', ip: '203.0.113.2', cidr: 29, mode: 'routed', status: 'up', description: 'Primary Fiber' },
              { id: makeNetId('if'), name: 'port1', ip: '10.10.0.1', cidr: 30, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up', description: 'To Core Switch' },
              { id: makeNetId('if'), name: 'dmz', ip: '172.16.50.1', cidr: 24, mode: 'routed', status: 'up', description: 'DMZ Segment' },
            ],
            firewallRules: [
              {
                id: makeNetId('fw'),
                order: 1,
                enabled: true,
                name: 'WAN_DNAT_WebApp',
                direction: 'WAN -> DMZ',
                action: 'ALLOW',
                src: 'Any',
                dst: '172.16.50.10/32',
                service: 'HTTPS/443',
                nat: 'DNAT',
                log: true,
                notes: 'VIP 203.0.113.3 -> 172.16.50.10',
              },
              {
                id: makeNetId('fw'),
                order: 2,
                enabled: true,
                name: 'Corp_Outbound_Web',
                direction: 'CORP -> WAN',
                action: 'ALLOW',
                src: '10.10.10.0/24',
                dst: 'Any',
                service: 'HTTPS/443, HTTP/80, DNS/53',
                nat: 'MASQ',
                log: true,
              },
              {
                id: makeNetId('fw'),
                order: 3,
                enabled: true,
                name: 'Guest_Isolate_Corp',
                direction: 'GUEST -> CORP',
                action: 'DENY',
                src: '10.10.30.0/24',
                dst: '10.10.0.0/16',
                service: 'Any',
                nat: 'NONE',
                log: true,
              },
              {
                id: makeNetId('fw'),
                order: 4,
                enabled: true,
                name: 'IT_Admin_Mgmt',
                direction: 'MGMT -> DMZ',
                action: 'ALLOW',
                src: '10.10.99.0/24',
                dst: '172.16.50.0/24',
                service: 'SSH/22, HTTPS/443',
                nat: 'NONE',
                log: true,
              },
            ],
            vlans: [
              { id: makeNetId('vl'), vlanId: 10, name: 'CORP_LAN', subnet: '10.10.10.0/24', gateway: '10.10.10.1', dhcp: true },
              { id: makeNetId('vl'), vlanId: 20, name: 'VOICE', subnet: '10.10.20.0/24', gateway: '10.10.20.1', dhcp: true },
              { id: makeNetId('vl'), vlanId: 30, name: 'GUEST_WIFI', subnet: '10.10.30.0/24', gateway: '10.10.30.1', dhcp: true },
              { id: makeNetId('vl'), vlanId: 99, name: 'MGMT', subnet: '10.10.99.0/24', gateway: '10.10.99.1', dhcp: false },
            ],
            ssids: [],
          },
          {
            id: coreId,
            type: 'core_switch',
            name: 'SW-CORE-01',
            model: 'Cisco Catalyst 9300',
            x: 530,
            y: 72,
            mgmtIp: '10.10.99.2',
            gateway: '10.10.99.1',
            zone: 'CORP',
            notes: 'Core Distribution L3 Switch · RSTP Root Bridge',
            interfaces: [
              { id: makeNetId('if'), name: 'Te1/0/1', ip: '10.10.0.2', cidr: 30, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up', description: 'FW Uplink' },
              { id: makeNetId('if'), name: 'Gi1/0/2', ip: '', cidr: 24, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up', description: 'To Access SW' },
              { id: makeNetId('if'), name: 'Gi1/0/3', ip: '', cidr: 24, mode: 'trunk', allowedVlans: '10,30,99', status: 'up', description: 'To Wi-Fi AP' },
            ],
            firewallRules: [],
            vlans: [
              { id: makeNetId('vl'), vlanId: 10, name: 'CORP_LAN', subnet: '10.10.10.0/24', gateway: '10.10.10.1', dhcp: true },
              { id: makeNetId('vl'), vlanId: 99, name: 'MGMT', subnet: '10.10.99.0/24', gateway: '10.10.99.1', dhcp: false },
            ],
            ssids: [],
          },
          {
            id: dmzSrvId,
            type: 'server',
            name: 'DMZ-WEB-01',
            model: 'Nginx Reverse Proxy',
            x: 295,
            y: 292,
            mgmtIp: '172.16.50.10',
            gateway: '172.16.50.1',
            zone: 'DMZ',
            notes: 'Public HTTPS 443 Endpoint',
            interfaces: [
              { id: makeNetId('if'), name: 'eth0', ip: '172.16.50.10', cidr: 24, mode: 'routed', status: 'up' },
            ],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: accId,
            type: 'switch',
            name: 'SW-FL1-ACC01',
            model: 'Catalyst 2960-X 48P',
            x: 530,
            y: 280,
            mgmtIp: '10.10.99.11',
            gateway: '10.10.99.1',
            zone: 'CORP',
            notes: 'Floor 1 PoE+ Access Switch (Port Security + DHCP Snooping)',
            interfaces: [
              { id: makeNetId('if'), name: 'Gi0/48', ip: '', cidr: 24, mode: 'trunk', allowedVlans: '10,20,30,99', status: 'up' },
              { id: makeNetId('if'), name: 'Gi0/1', ip: '', cidr: 24, mode: 'access', vlanId: 10, status: 'up' },
            ],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: apId,
            type: 'ap',
            name: 'AP-FL1-01',
            model: 'Wi-Fi 6E PoE AP',
            x: 750,
            y: 72,
            mgmtIp: '10.10.99.31',
            gateway: '10.10.99.1',
            zone: 'WLAN',
            notes: 'Multi-SSID Trunk to Core Switch',
            interfaces: [
              { id: makeNetId('if'), name: 'eth0', ip: '10.10.99.31', cidr: 24, mode: 'trunk', allowedVlans: '10,30,99', status: 'up' },
            ],
            firewallRules: [],
            vlans: [],
            ssids: [
              { id: makeNetId('wl'), ssid: 'Office-Corp', security: 'WPA3-Enterprise', vlanId: 10, band: 'Dual/Tri' },
              { id: makeNetId('wl'), ssid: 'Office-Guest', security: 'Open+Captive', vlanId: 30, band: '5GHz' },
            ],
          },
          {
            id: pcId,
            type: 'pc',
            name: 'ENG-LAPTOP-01',
            model: 'Admin Workstation',
            x: 750,
            y: 280,
            mgmtIp: '10.10.10.55',
            gateway: '10.10.10.1',
            zone: 'CORP',
            notes: 'VLAN 10 · Allowed SSH/HTTPS Mgmt',
            interfaces: [
              { id: makeNetId('if'), name: 'NIC0', ip: '10.10.10.55', cidr: 24, mode: 'access', vlanId: 10, status: 'up' },
            ],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
        ],
        links: [
          {
            id: makeNetId('lnk'),
            fromDeviceId: ispId,
            fromPort: 'Handoff',
            toDeviceId: fwId,
            toPort: 'wan1',
            cableType: 'wan',
            speed: '500M Fiber',
            status: 'up',
          },
          {
            id: makeNetId('lnk'),
            fromDeviceId: fwId,
            fromPort: 'dmz',
            toDeviceId: dmzSrvId,
            toPort: 'eth0',
            cableType: 'copper',
            speed: '1G',
            vlanTag: 'DMZ',
            status: 'up',
          },
          {
            id: makeNetId('lnk'),
            fromDeviceId: fwId,
            fromPort: 'port1',
            toDeviceId: coreId,
            toPort: 'Te1/0/1',
            cableType: 'fiber',
            speed: '10G SFP+',
            vlanTag: 'Trunk 10,20,30,99',
            status: 'up',
          },
          {
            id: makeNetId('lnk'),
            fromDeviceId: coreId,
            fromPort: 'Gi1/0/2',
            toDeviceId: accId,
            toPort: 'Gi0/48',
            cableType: 'fiber',
            speed: '10G',
            vlanTag: 'Trunk 10,20,30,99',
            status: 'up',
          },
          {
            id: makeNetId('lnk'),
            fromDeviceId: coreId,
            fromPort: 'Gi1/0/3',
            toDeviceId: apId,
            toPort: 'eth0',
            cableType: 'copper',
            speed: '2.5G PoE+',
            vlanTag: 'Trunk 10,30,99',
            status: 'up',
          },
          {
            id: makeNetId('lnk'),
            fromDeviceId: accId,
            fromPort: 'Gi0/1',
            toDeviceId: pcId,
            toPort: 'NIC0',
            cableType: 'copper',
            speed: '1G',
            vlanTag: 'VLAN 10',
            status: 'up',
          },
        ],
      };
    },
  },
  {
    id: 'dual-isp-ha-vpn',
    name: 'Dual-ISP HA Firewall + Site VPN',
    description: 'Active/Passive HA Firewalls, Dual ISP WAN failover & IPsec Site-to-Site VPN',
    create: () => {
      const ispA = makeNetId('dev');
      const ispB = makeNetId('dev');
      const fw1 = makeNetId('dev');
      const branchVpn = makeNetId('dev');
      const core = makeNetId('dev');

      return {
        version: 1,
        title: 'HA Perimeter + Dual-ISP + IPsec VPN',
        gridSnap: true,
        showZones: true,
        showPortLabels: true,
        showIpLabels: true,
        zones: [
          { id: makeNetId('zn'), name: 'DUAL WAN / ISP', cidr: 'SD-WAN Failover', color: '#dc2626', x: 30, y: 30, w: 200, h: 330 },
          { id: makeNetId('zn'), name: 'HQ FIREWALL + CORE', cidr: '10.20.0.0/16', color: '#0284c7', x: 280, y: 30, w: 460, h: 330 },
        ],
        devices: [
          {
            id: ispA,
            type: 'cloud',
            name: 'ISP-A (Primary Fiber)',
            model: '1G Leased Line',
            x: 65,
            y: 65,
            mgmtIp: '198.51.100.1',
            gateway: '',
            zone: 'WAN1',
            notes: 'Primary SLA Link',
            interfaces: [{ id: makeNetId('if'), name: 'WAN-A', ip: '198.51.100.1', cidr: 30, mode: 'routed', status: 'up' }],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: ispB,
            type: 'cloud',
            name: 'ISP-B (Backup 5G)',
            model: '300M Failover',
            x: 65,
            y: 235,
            mgmtIp: '192.0.2.1',
            gateway: '',
            zone: 'WAN2',
            notes: 'Automatic SD-WAN Failover',
            interfaces: [{ id: makeNetId('if'), name: 'WAN-B', ip: '192.0.2.1', cidr: 30, mode: 'routed', status: 'up' }],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: fw1,
            type: 'ngfw',
            name: 'FW-HQ-HA',
            model: 'HA Active-Passive Cluster',
            x: 325,
            y: 145,
            mgmtIp: '10.20.99.1',
            gateway: '198.51.100.1',
            zone: 'PERIMETER',
            notes: 'IKEv2 AES-256-GCM IPsec Tunnel + SD-WAN SLA Monitor',
            interfaces: [
              { id: makeNetId('if'), name: 'wan1', ip: '198.51.100.2', cidr: 30, mode: 'routed', status: 'up' },
              { id: makeNetId('if'), name: 'wan2', ip: '192.0.2.2', cidr: 30, mode: 'routed', status: 'up' },
              { id: makeNetId('if'), name: 'ipsec0', ip: '169.254.10.1', cidr: 30, mode: 'routed', status: 'up' },
              { id: makeNetId('if'), name: 'lan', ip: '10.20.0.1', cidr: 24, mode: 'trunk', allowedVlans: '10,20,99', status: 'up' },
            ],
            firewallRules: [
              {
                id: makeNetId('fw'),
                order: 1,
                enabled: true,
                name: 'HQ_to_DR_VPN',
                direction: 'LAN -> VPN',
                action: 'ALLOW',
                src: '10.20.0.0/16',
                dst: '10.50.0.0/16',
                service: 'Any',
                nat: 'NONE',
                log: true,
              },
            ],
            vlans: [],
            ssids: [],
          },
          {
            id: core,
            type: 'core_switch',
            name: 'HQ-CORE-STACK',
            model: 'L3 Core Switch',
            x: 560,
            y: 75,
            mgmtIp: '10.20.99.2',
            gateway: '10.20.99.1',
            zone: 'HQ-CORE',
            notes: 'OSPF Area 0 / VLAN Gateways',
            interfaces: [{ id: makeNetId('if'), name: 'Te1/0/1', ip: '10.20.0.2', cidr: 24, mode: 'trunk', allowedVlans: '10,20,99', status: 'up' }],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
          {
            id: branchVpn,
            type: 'vpn',
            name: 'DR-SITE-VPN',
            model: 'Remote Cloud / DR',
            x: 560,
            y: 245,
            mgmtIp: '10.50.0.1',
            gateway: '',
            zone: 'REMOTE-VPN',
            notes: 'Remote DR Subnet 10.50.0.0/16',
            interfaces: [{ id: makeNetId('if'), name: 'tun0', ip: '169.254.10.2', cidr: 30, mode: 'routed', status: 'up' }],
            firewallRules: [],
            vlans: [],
            ssids: [],
          },
        ],
        links: [
          { id: makeNetId('lnk'), fromDeviceId: ispA, fromPort: 'WAN-A', toDeviceId: fw1, toPort: 'wan1', cableType: 'wan', speed: '1G Fiber', status: 'up' },
          { id: makeNetId('lnk'), fromDeviceId: ispB, fromPort: 'WAN-B', toDeviceId: fw1, toPort: 'wan2', cableType: 'wan', speed: '300M Backup', status: 'up' },
          { id: makeNetId('lnk'), fromDeviceId: fw1, fromPort: 'lan', toDeviceId: core, toPort: 'Te1/0/1', cableType: 'fiber', speed: '10G LACP', status: 'up' },
          { id: makeNetId('lnk'), fromDeviceId: fw1, fromPort: 'ipsec0', toDeviceId: branchVpn, toPort: 'tun0', cableType: 'vpn', speed: 'IKEv2 AES-256', status: 'up' },
        ],
      };
    },
  },
  {
    id: 'blank-lab',
    name: 'Blank Network Canvas',
    description: 'Clean slate to architect your own firewall & LAN diagram',
    create: () => ({
      version: 1,
      title: 'Custom Network Topology',
      gridSnap: true,
      showZones: true,
      showPortLabels: true,
      showIpLabels: true,
      zones: [],
      devices: [
        {
          id: makeNetId('dev'),
          type: 'ngfw',
          name: 'FW-01',
          model: 'NGFW Firewall',
          x: 240,
          y: 160,
          mgmtIp: '10.0.0.1',
          gateway: '',
          zone: 'PERIMETER',
          notes: '',
          interfaces: [
            { id: makeNetId('if'), name: 'wan1', ip: '', cidr: 24, mode: 'routed', status: 'up' },
            { id: makeNetId('if'), name: 'lan', ip: '10.0.0.1', cidr: 24, mode: 'trunk', allowedVlans: '10,20', status: 'up' },
          ],
          firewallRules: [],
          vlans: [],
          ssids: [],
        },
      ],
      links: [],
    }),
  },
];
