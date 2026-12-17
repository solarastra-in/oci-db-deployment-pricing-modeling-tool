import { InfraModel } from '../types';

export type MaaTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Hybrid / DR';

export type TopologyFamilyId =
  | 'ExaCS-Dedicated'
  | 'Autonomous-Dedicated'
  | 'Autonomous-Serverless'
  | 'Base-DB'
  | 'ExaDB-XS'
  | 'Additional';

export interface WorkedMetricRow {
  metric: string;
  values: (string | number)[];
  sizingBasis: string;
}

export interface WorkedQuantityTable {
  title: string;
  subtitle: string;
  columns: { label: string; topologyId?: string }[];
  rows: WorkedMetricRow[];
}

export interface TopologyFamily {
  id: TopologyFamilyId;
  label: string;
  shortLabel: string;
  mappedModels: InfraModel[];
  description: string;
  diagramUrl: string;
  diagramTitle: string;
  diagramCaption: string;
  workedQuantities?: WorkedQuantityTable;
}

export interface MaaTopologySpec {
  id: string;
  familyId: TopologyFamilyId;
  name: string;
  shortName: string;
  tier: MaaTier;
  certificationStatus: string;
  topologySummary: string;
  bomChangeSummary: string;
  metersAffected: string[];
  placementNotes: string;
  diagramUrl: string;
  diagramLabel: string;
  sla: {
    localHaRto: string;
    regionalDrRto: string;
    rpo: string;
    plannedMaintenance: string;
    protectionScope: string;
  };
  keyTechnologies: string[];
}

export interface MaaTierComparison {
  tier: MaaTier;
  targetWorkloads: string;
  localHaRto: string;
  regionalDrRto: string;
  rpo: string;
  plannedDowntime: string;
  coreTechnologies: string;
  ociServices: string;
}

export interface BomMeterRule {
  deployment: string;
  lineItem: string;
  meter: string;
  sizingRule: string;
}

export interface OracleReference {
  title: string;
  supports: string;
  url: string;
}

export const TOPOLOGY_FAMILIES: TopologyFamily[] = [
  {
    id: 'ExaCS-Dedicated',
    label: 'ExaCS Dedicated (ExaDB-D)',
    shortLabel: 'ExaDB-D',
    mappedModels: ['ExaCS-Dedicated', 'ExaCS-Dedicated-MV'],
    description:
      'Dedicated Exadata X11M / X11MV infrastructure with isolated database and storage servers, supporting MAA Silver through Diamond topologies.',
    diagramUrl: '/assets/aistudio/OCI_ExaCS_Dedicated_Topologies_7119a88c.png',
    diagramTitle: 'ExaCS Dedicated (ExaDB-D) Reference Topologies',
    diagramCaption:
      'Silver RAC, Gold Active Data Guard, Platinum with Oracle AI Database 26ai, and Platinum with OCI GoldenGate.',
    workedQuantities: {
      title: 'ExaCS Dedicated (ExaDB-D X11M) — Illustrative BOM Comparison',
      subtitle:
        'Reference quantities assuming independent X11M sites (2 DB servers + 3 storage servers per footprint, 16 enabled ECPUs/VM, 5 TB/copy).',
      columns: [
        { label: 'Silver RAC', topologyId: 'exadb-d-silver' },
        { label: 'Gold ADG', topologyId: 'exadb-d-gold' },
        { label: 'Platinum 26ai', topologyId: 'exadb-d-platinum-26ai' },
        { label: 'Platinum GoldenGate', topologyId: 'exadb-d-platinum-gg' },
      ],
      rows: [
        {
          metric: 'Dedicated infrastructure footprints',
          values: [1, 2, 2, 2],
          sizingBasis: 'One footprint per site. Both writable stacks share site infrastructure in the GoldenGate case.',
        },
        {
          metric: 'Physical database servers (B110627)',
          values: [2, 4, 4, 4],
          sizingBasis: 'Count physical database servers once per dedicated footprint (2 minimum on X11M).',
        },
        {
          metric: 'Physical storage servers (B110629)',
          values: [3, 6, 6, 6],
          sizingBasis: 'Count physical storage servers once per dedicated footprint (3 minimum on X11M).',
        },
        {
          metric: 'RAC VM clusters',
          values: [1, 2, 2, 4],
          sizingBasis: 'One cluster per primary or standby role. Gold and Platinum 26ai share the same cluster pair.',
        },
        {
          metric: 'Total RAC database VMs',
          values: [2, 4, 4, 8],
          sizingBasis: 'Two RAC VMs per cluster on separate physical database servers.',
        },
        {
          metric: 'Total enabled database ECPUs',
          values: [32, 64, 64, 128],
          sizingBasis: '16 enabled ECPUs/VM illustrative example (X11M active VM minimum is 8 ECPUs). Billed separately from infrastructure.',
        },
        {
          metric: 'Total planned DB allocation (TB)',
          values: [5, 10, 10, 20],
          sizingBasis: '5 TB per copy planned inside the dedicated footprint; size operational headroom separately.',
        },
        {
          metric: 'OCI GoldenGate deployments',
          values: [0, 0, 0, 2],
          sizingBasis: 'Two managed GoldenGate deployments at 2 OCPUs each; 26ai Platinum route uses Active Data Guard.',
        },
        {
          metric: 'Total OCI GoldenGate base OCPUs',
          values: [0, 0, 0, 4],
          sizingBasis: 'Add trail storage, metrics, and any GoldenGate autoscale independently.',
        },
      ],
    },
  },
  {
    id: 'Autonomous-Dedicated',
    label: 'Autonomous Dedicated (ADB-D)',
    shortLabel: 'ADB-D',
    mappedModels: ['Autonomous-Dedicated'],
    description:
      'Autonomous AI Database on Dedicated Exadata Infrastructure with Autonomous VM Clusters (AVMCs) and container-level Autonomous Data Guard.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Dedicated_Topologies_b5b2478f.png',
    diagramTitle: 'Autonomous Dedicated (ADB-D) Reference Topologies',
    diagramCaption:
      'Silver baseline, Gold Autonomous Data Guard, Platinum with 26ai Autonomous Data Guard, and Platinum with GoldenGate.',
    workedQuantities: {
      title: 'Autonomous Dedicated (ADB-D X11M) — Illustrative BOM Comparison',
      subtitle:
        'Reference quantities using 1 AVMC per dedicated site (2 nodes, 80 reserved ECPUs/node, 16 base DB ECPUs/copy, 8 TB reserved storage/AVMC).',
      columns: [
        { label: 'Silver', topologyId: 'adb-d-silver' },
        { label: 'Gold Auton. DG', topologyId: 'adb-d-gold' },
        { label: 'Platinum 26ai', topologyId: 'adb-d-platinum-26ai' },
        { label: 'Platinum GoldenGate', topologyId: 'adb-d-platinum-gg' },
      ],
      rows: [
        {
          metric: 'Dedicated infrastructure footprints',
          values: [1, 2, 2, 2],
          sizingBasis: 'One new X11M infrastructure footprint per site when existing spare capacity is unavailable.',
        },
        {
          metric: 'Autonomous Exadata VM clusters (AVMC)',
          values: [1, 2, 2, 2],
          sizingBasis: 'One Autonomous VM cluster per dedicated footprint (2 nodes per cluster).',
        },
        {
          metric: 'Total AVMC ECPU capacity',
          values: [160, 320, 320, 320],
          sizingBasis: 'Provisioned resource pool (40 ECPUs/node floor). Database instance ECPU billing is separate.',
        },
        {
          metric: 'Autonomous DB containers (ACD)',
          values: [1, 2, 2, 4],
          sizingBasis: 'One container per protected database copy or writable peer.',
        },
        {
          metric: 'Physical standby containers',
          values: [0, 1, 1, 2],
          sizingBasis: 'Autonomous Data Guard standbys operate at container (ACD) level.',
        },
        {
          metric: 'Total base database ECPUs',
          values: [16, 32, 32, 64],
          sizingBasis: 'Each running writable DB and Data Guard peer uses base ECPUs (primary autoscale is additional).',
        },
        {
          metric: 'Total reserved Exadata storage (TB)',
          values: [8, 16, 16, 16],
          sizingBasis: '8 TB per AVMC illustrative allocation (6.61 TB Oracle provisioning floor).',
        },
        {
          metric: 'OCI GoldenGate deployments / OCPUs',
          values: ['0 / 0', '0 / 0', '0 / 0', '2 / 4'],
          sizingBasis: 'Managed GoldenGate deployments (2 OCPUs each) only for manual bidirectional Platinum path.',
        },
      ],
    },
  },
  {
    id: 'Autonomous-Serverless',
    label: 'Autonomous Serverless (ADB-S)',
    shortLabel: 'ADB-S',
    mappedModels: ['Autonomous-Serverless'],
    description:
      'Fully managed Autonomous AI Database Serverless with built-in RAC, elastic ECPU autoscaling, and local or cross-region Autonomous Data Guard peers.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Serverless_Topologies_648e8d25.png',
    diagramTitle: 'Autonomous Serverless (ADB-S) Reference Topologies',
    diagramCaption:
      'Silver baseline, Gold with local peer, Gold with local + remote peers, and Remote standby only.',
    workedQuantities: {
      title: 'Autonomous Serverless (ADB-S) — Illustrative BOM Comparison',
      subtitle:
        'Reference quantities for an 8 base ECPU, 2 TB primary database applying Oracle local (1×) and remote (2×) peer storage billing multipliers.',
      columns: [
        { label: 'Silver', topologyId: 'adb-s-silver' },
        { label: 'Gold Local', topologyId: 'adb-s-gold-local' },
        { label: 'Gold Local + Remote', topologyId: 'adb-s-gold-local-remote' },
        { label: 'Remote Only', topologyId: 'adb-s-remote-only' },
      ],
      rows: [
        {
          metric: 'Local peer count (same region)',
          values: [0, 1, 1, 0],
          sizingBasis: 'Same-region Autonomous Data Guard enabling automatic failover.',
        },
        {
          metric: 'Remote peer count (cross-region)',
          values: [0, 0, 1, 1],
          sizingBasis: 'Adds regional disaster protection; remote-only cross-region Gold certification is planned.',
        },
        {
          metric: 'Local peer DB storage multiplier',
          values: ['—', '1×', '1×', '—'],
          sizingBasis: 'Oracle billing rule: local standby bills 1× primary database storage.',
        },
        {
          metric: 'Remote peer DB storage multiplier',
          values: ['—', '—', '2×', '2×'],
          sizingBasis: 'Oracle billing rule: cross-region standby bills 2× primary database storage.',
        },
        {
          metric: 'Total base ECPUs (primary + peers)',
          values: [8, 16, 24, 16],
          sizingBasis: 'Each peer adds 1× primary base ECPUs; primary autoscale compute is excluded from peers.',
        },
        {
          metric: 'Total billed DB storage (TB)',
          values: [2, 4, 8, 6],
          sizingBasis: 'Primary + peer billed DB storage. Cross-region backup copies use a separate meter.',
        },
      ],
    },
  },
  {
    id: 'Base-DB',
    label: 'Oracle Base Database Service',
    shortLabel: 'Base DB',
    mappedModels: ['Base-DB'],
    description:
      'VM-based Oracle Database Service supporting single-node Bronze, 2-node RAC or local Data Guard Silver, and symmetric 2×2 RAC + Active Data Guard Gold.',
    diagramUrl: '/assets/aistudio/OCI_BaseDB_Topologies_d01ece88.png',
    diagramTitle: 'Oracle Base Database Service Reference Topologies',
    diagramCaption:
      'BaseDB Bronze single-node, Silver with RAC, Silver with local Data Guard, and Gold RAC + Active Data Guard.',
    workedQuantities: {
      title: 'Oracle Base Database Service — Illustrative BOM Comparison',
      subtitle:
        'Reference quantities using 8 OCPUs/VM and 1,024 GB block storage per DB system (choose RAC-eligible shapes for RAC tiers).',
      columns: [
        { label: 'Bronze Single-Node', topologyId: 'basedb-bronze' },
        { label: 'Silver RAC', topologyId: 'basedb-silver-rac' },
        { label: 'Silver Local DG', topologyId: 'basedb-silver-dg' },
        { label: 'Gold RAC + ADG', topologyId: 'basedb-gold' },
      ],
      rows: [
        {
          metric: 'DB systems provisioned',
          values: [1, 1, 2, 2],
          sizingBasis: 'A Data Guard standby requires a second independently provisioned DB system.',
        },
        {
          metric: 'VMs per DB system',
          values: [1, 2, 1, 2],
          sizingBasis: 'Single-node uses 1 VM; RAC uses 2 VMs sharing block storage.',
        },
        {
          metric: 'Total database VMs',
          values: [1, 2, 2, 4],
          sizingBasis: 'DB systems × VMs per system.',
        },
        {
          metric: 'Total database compute (OCPUs)',
          values: [8, 16, 16, 32],
          sizingBasis: 'Each RAC and standby VM is metered individually.',
        },
        {
          metric: 'Total DB block storage (GB)',
          values: [1024, 1024, 2048, 2048],
          sizingBasis: 'RAC nodes share storage inside one DB system; standbys provision independent storage.',
        },
        {
          metric: 'Failover observers (if self-managed)',
          values: [0, 0, 1, 1],
          sizingBasis: 'Budget an independent Fast-Start Failover observer compute node where automatic failover is used.',
        },
        {
          metric: 'License Included edition',
          values: ['Enterprise', 'Extreme Perf.', 'Enterprise', 'Extreme Perf.'],
          sizingBasis: 'Enterprise Edition for standard DG; Extreme Performance (or eligible BYOL) for RAC & Active Data Guard.',
        },
      ],
    },
  },
  {
    id: 'ExaDB-XS',
    label: 'Exascale Shared (ExaDB-XS)',
    shortLabel: 'ExaDB-XS',
    mappedModels: [],
    description:
      'Hyper-elastic Exadata Database Service on Exascale Infrastructure metering reserved RDMA compute, enabled DB compute, VM filesystems, and database storage vaults independently.',
    diagramUrl: '/assets/aistudio/OCI_Exascale_Shared_Topologies_0368d60f.png',
    diagramTitle: 'Exadata Exascale Shared (ExaDB-XS) Reference Topologies',
    diagramCaption:
      'ExaDB-XS single-node entry shape, Silver 2-node RAC cluster, and Gold cross-region RAC + Active Data Guard.',
    workedQuantities: {
      title: 'Exascale Shared / Elastic (ExaDB-XS) — Illustrative BOM Comparison',
      subtitle:
        'Reference quantities using documented minimums: 8 reserved ECPUs/VM, 8 enabled DB ECPUs/VM, 220 GB 26ai filesystem/VM, 300 GB vault/cluster.',
      columns: [
        { label: 'Single-Node / Bronze', topologyId: 'exadb-xs-single' },
        { label: 'Silver RAC', topologyId: 'exadb-xs-silver' },
        { label: 'Gold Cross-Region', topologyId: 'exadb-xs-gold' },
      ],
      rows: [
        {
          metric: 'Exascale VM clusters',
          values: [1, 1, 2],
          sizingBasis: 'Silver uses one 2-node RAC cluster; Gold adds a symmetric peer cluster.',
        },
        {
          metric: 'Total database VMs',
          values: [1, 2, 4],
          sizingBasis: '1 VM (Bronze), 2 VMs (Silver RAC), 4 VMs (2×2 Gold RAC + ADG).',
        },
        {
          metric: 'Total reserved RDMA ECPUs',
          values: [8, 16, 32],
          sizingBasis: '8 ECPUs/VM documented floor; billed via the reserved RDMA infrastructure meter.',
        },
        {
          metric: 'Total enabled DB ECPUs',
          values: [8, 16, 32],
          sizingBasis: 'Billed separately from reserved RDMA compute using License Included or BYOL.',
        },
        {
          metric: 'Total VM filesystem (GB)',
          values: [220, 440, 880],
          sizingBasis: '220 GB minimum per VM on 26ai (260 GB on 19c).',
        },
        {
          metric: 'Database storage vaults / Total GB',
          values: ['1 / 300 GB', '1 / 300 GB', '2 / 600 GB'],
          sizingBasis: '300 GB documented minimum per vault; size to workload data + headroom + optional flash.',
        },
      ],
    },
  },
  {
    id: 'Additional',
    label: 'Additional & Hybrid Patterns',
    shortLabel: 'Additional',
    mappedModels: [],
    description:
      'Advanced and hybrid OCI patterns including ExaDB-D Diamond active-active, Exascale storage on dedicated Exadata, Cross-Service ExaDB-D/XS Data Guard, Backup-based Regional DR, and Aurous refreshable copies.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramTitle: 'Additional & Hybrid OCI Database Topologies',
    diagramCaption:
      'Exascale on dedicated Exadata, Mixed ExaDB-D & ExaDB-XS, ExaDB-D Diamond, ADB-S backup-based DR, and Aurous refreshable copy.',
  },
];

export const MAA_TOPOLOGIES: MaaTopologySpec[] = [
  // ── ExaCS Dedicated (ExaDB-D) ────────────────────────────────────────────────
  {
    id: 'exadb-d-silver',
    familyId: 'ExaCS-Dedicated',
    name: 'ExaDB-D Silver (RAC Local HA)',
    shortName: 'Silver — RAC Local HA',
    tier: 'Silver',
    certificationStatus: 'MAA Silver Certified (Default Service Design)',
    topologySummary:
      'One dedicated Exadata infrastructure footprint hosting a 2-node RAC VM cluster on separate physical database servers with managed automated backups.',
    bomChangeSummary:
      '1 dedicated infrastructure footprint (min 2 DB servers + 3 storage servers on X11M/X11MV), enabled VM cluster ECPUs, and Autonomous Recovery Service / Object Storage backups.',
    metersAffected: [
      'Exadata Dedicated DB Servers (B110627)',
      'Exadata Dedicated Storage Servers (B110629)',
      'Enabled Database ECPU-hours (B110632 / B95704)',
      'Managed Backups (Recovery Service B95240 / Object Storage)',
    ],
    placementNotes:
      'Default ExaDB-D deployment model. Infrastructure servers are metered independently from enabled database ECPUs. Protects against single DB server or storage cell failure without site-level standby.',
    diagramUrl: '/assets/aistudio/OCI_ExaCS_Dedicated_Topologies_7119a88c.png',
    diagramLabel: 'Shown in ExaDB-D Overview (Panel 1: ExaDB-D Silver)',
    sla: {
      localHaRto: '< 60 sec (RAC node failover)',
      regionalDrRto: 'Hours (backup restore)',
      rpo: 'Zero (local) / < 15 min (backup)',
      plannedMaintenance: 'Zero downtime (rolling RAC patching)',
      protectionScope: 'Server, instance, and storage cell failures within 1 site',
    },
    keyTechnologies: ['Oracle RAC', 'Exadata Storage Grid', 'Autonomous Recovery Service', 'Application Continuity'],
  },
  {
    id: 'exadb-d-gold',
    familyId: 'ExaCS-Dedicated',
    name: 'ExaDB-D Gold (RAC + Active Data Guard)',
    shortName: 'Gold — RAC + Active Data Guard',
    tier: 'Gold',
    certificationStatus: 'MAA Gold Certified (Cross-AD & Cross-Region)',
    topologySummary:
      'Primary RAC VM cluster paired with an independent Standby RAC VM cluster via Active Data Guard and Fast-Start Failover across availability domains or OCI regions.',
    bomChangeSummary:
      'Adds +1 standby RAC VM cluster, standby enabled DB ECPUs, and database storage capacity. Adds a second dedicated infrastructure footprint when no eligible peer capacity exists, plus redo transport networking and observer.',
    metersAffected: [
      '2× Dedicated Infrastructure Footprints (if no existing peer)',
      'Primary + Standby Enabled DB ECPUs',
      'Active Data Guard Redo Transport & Cross-Region Egress',
      'Fast-Start Failover Observer Compute (if self-managed)',
    ],
    placementNotes:
      'Certified for both cross-AD and cross-region deployments. Standby may share existing eligible dedicated Exadata capacity if isolation policy permits.',
    diagramUrl: '/assets/aistudio/OCI_ExaCS_Dedicated_Topologies_7119a88c.png',
    diagramLabel: 'Shown in ExaDB-D Overview (Panel 2: ExaDB-D Gold)',
    sla: {
      localHaRto: '< 10 sec',
      regionalDrRto: '< 30 sec (automated FSFO)',
      rpo: 'Zero (Sync) / Near-Zero (Async)',
      plannedMaintenance: 'Zero or near-zero (switchover / DBMS_ROLLING)',
      protectionScope: 'Node, cluster, storage, availability domain, and full region outages',
    },
    keyTechnologies: ['Oracle RAC', 'Active Data Guard', 'Fast-Start Failover (FSFO)', 'Automatic Block Repair'],
  },
  {
    id: 'exadb-d-platinum-26ai',
    familyId: 'ExaCS-Dedicated',
    name: 'ExaDB-D Platinum with Oracle AI Database 26ai',
    shortName: 'Platinum — 26ai Active Data Guard',
    tier: 'Platinum',
    certificationStatus: 'MAA Platinum Certified (Oracle AI Database 26ai)',
    topologySummary:
      'Primary and independent peer Exadata RAC clusters running Oracle AI Database 26ai with Active Data Guard, achieving Platinum-grade sub-3-second failover and zero-downtime planned maintenance without GoldenGate.',
    bomChangeSummary:
      'Can reuse the exact Gold infrastructure and ECPU resource counts (2 footprints, 2 RAC clusters, 64 illustrative ECPUs) — avoiding dedicated GoldenGate replication servers while achieving Platinum SLA.',
    metersAffected: [
      'Same 2-site Dedicated Infrastructure & ECPU footprint as Gold',
      'Active Data Guard + 26ai Zero-Downtime Upgrade / Switchover features',
      'Zero additional OCI GoldenGate OCPU meters required',
    ],
    placementNotes:
      'Oracle AI Database 26ai delivers up to 5× faster Active Data Guard failovers and 3× faster switchovers, enabling Platinum certification with a two-role ADG topology.',
    diagramUrl: '/assets/aistudio/OCI_ExaCS_Dedicated_Topologies_7119a88c.png',
    diagramLabel: 'Shown in ExaDB-D Overview (Panel 3: ExaDB-D Platinum with 26ai)',
    sla: {
      localHaRto: '< 3 sec',
      regionalDrRto: '< 3 sec – < 30 sec (26ai optimized)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero downtime (online patching & upgrades)',
      protectionScope: 'Full regional outages, corruptions, and zero-downtime release upgrades',
    },
    keyTechnologies: ['Oracle AI Database 26ai', 'Exadata RAC', 'Active Data Guard 26ai', 'Transparent Application Continuity'],
  },
  {
    id: 'exadb-d-platinum-gg',
    familyId: 'ExaCS-Dedicated',
    name: 'ExaDB-D Platinum with GoldenGate',
    shortName: 'Platinum — Dual Writable + GoldenGate',
    tier: 'Platinum',
    certificationStatus: 'MAA Platinum Certified (Multi-Active / Logical Replication)',
    topologySummary:
      'Two writable Exadata RAC clusters (Site A and Site B) synchronized bidirectionally via OCI GoldenGate, with each writable cluster protected by its own physical Active Data Guard standby in the peer site.',
    bomChangeSummary:
      'Expands from 2 to 4 RAC VM clusters (8 RAC VMs, 2× Gold enabled ECPUs) across the two site footprints, plus 2 managed OCI GoldenGate deployments (base OCPUs, autoscale, trail storage) and Global Data Services routing.',
    metersAffected: [
      '2 Dedicated Footprints hosting 4 RAC VM Clusters (2 Writable + 2 Physical Standbys)',
      '2× Gold Enabled Database ECPUs & Planned DB Capacity',
      'OCI GoldenGate OCPU-hours, Autoscale & Trail Storage',
      'Global Data Services / Traffic Routing & Cross-Region Network',
    ],
    placementNotes:
      'Both writable stacks and their cross-site standbys can share the two dedicated infrastructure footprints if sized with sufficient memory, ECPU, and storage headroom.',
    diagramUrl: '/assets/aistudio/OCI_ExaCS_Dedicated_Topologies_7119a88c.png',
    diagramLabel: 'Shown in ExaDB-D Overview (Panel 4: ExaDB-D Platinum with GoldenGate)',
    sla: {
      localHaRto: '< 3 sec',
      regionalDrRto: '< 3 sec (instant routing to active peer)',
      rpo: 'Zero or near-zero (sub-second GG apply)',
      plannedMaintenance: 'Zero downtime (drain & route to live peer)',
      protectionScope: 'Zero-downtime application & database upgrades, logical migrations, multi-site outages',
    },
    keyTechnologies: ['Oracle RAC', 'Active Data Guard', 'OCI GoldenGate', 'Global Data Services (GDS)'],
  },
  {
    id: 'exadb-d-diamond',
    familyId: 'ExaCS-Dedicated',
    name: 'ExaDB-D Diamond (Active-Active 26ai + GoldenGate)',
    shortName: 'Diamond — Continuous Active-Active',
    tier: 'Diamond',
    certificationStatus: 'MAA Diamond Certified (Highest OCI Availability Tier)',
    topologySummary:
      'Two continuously writable Oracle AI Database 26ai RAC clusters on Exadata, each protected by its own Active Data Guard physical standby and interconnected by GoldenGate 26ai for continuous multi-region active-active operation.',
    bomChangeSummary:
      'Requires two full writable Exadata RAC stacks each with dedicated Active Data Guard physical protection, GoldenGate 26ai replication compute/trails, and active-active application routing (or Globally Distributed AI Database with Raft).',
    metersAffected: [
      '2 Full Writable Exadata RAC Stacks + Dedicated Physical ADG Protection',
      'OCI GoldenGate 26ai Deployment OCPUs & Trail Storage',
      'Active-Active Traffic Steering / Global Data Services',
      'Optional Alternative: Globally Distributed AI Database 26ai with Raft Replication',
    ],
    placementNotes:
      'Highest Oracle MAA tier for mission-critical global financial, telco, and core SaaS systems requiring continuous write availability across geographies. Also supported via Globally Distributed AI Database 26ai with Raft.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramLabel: 'Shown in Additional Topologies (Panel 3: ExaDB-D Diamond)',
    sla: {
      localHaRto: '< 3 sec (transparent)',
      regionalDrRto: 'Zero / < 3 sec (active-active)',
      rpo: 'Zero (synchronous / Raft / GG conflict resolution)',
      plannedMaintenance: 'Zero downtime across all stack layers',
      protectionScope: 'Simultaneous multi-region continuous read/write survivability',
    },
    keyTechnologies: ['Oracle AI Database 26ai', 'Exadata RAC', 'Active Data Guard', 'GoldenGate 26ai / Raft Sharding'],
  },

  // ── Autonomous Dedicated (ADB-D) ─────────────────────────────────────────────
  {
    id: 'adb-d-silver',
    familyId: 'Autonomous-Dedicated',
    name: 'Autonomous Dedicated Silver',
    shortName: 'Silver — Dedicated AVMC + Backups',
    tier: 'Silver',
    certificationStatus: 'MAA Silver Certified (Default Service Design)',
    topologySummary:
      'Single dedicated Exadata infrastructure with one Autonomous Exadata VM Cluster (AVMC), Autonomous Container Database (ACD), and managed automated backups.',
    bomChangeSummary:
      'Dedicated Exadata infrastructure footprint plus Autonomous Database ECPU-hours and billable backup storage. Provisioning AVMC and ACD alone does not start DB compute billing.',
    metersAffected: [
      'Dedicated Exadata Infrastructure (B110627 + B110629)',
      'Autonomous Database Dedicated ECPUs (base + primary autoscale)',
      'Managed Backup Storage (Recovery Service / Object Storage)',
    ],
    placementNotes:
      'Default Autonomous Dedicated architecture with built-in RAC and automated rolling infrastructure patching.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Dedicated_Topologies_b5b2478f.png',
    diagramLabel: 'Shown in Autonomous Dedicated Overview (Panel 1: Silver)',
    sla: {
      localHaRto: '< 60 sec (built-in RAC)',
      regionalDrRto: 'Hours (backup restore)',
      rpo: 'Zero (local) / < 15 min (backup)',
      plannedMaintenance: 'Zero downtime (Autonomous rolling patching)',
      protectionScope: 'Server and storage node failures within primary site',
    },
    keyTechnologies: ['Autonomous Exadata VM Cluster', 'Built-in RAC', 'Autonomous Container DB', 'Managed Backups'],
  },
  {
    id: 'adb-d-gold',
    familyId: 'Autonomous-Dedicated',
    name: 'Autonomous Dedicated Gold (Autonomous Data Guard)',
    shortName: 'Gold — Autonomous Data Guard',
    tier: 'Gold',
    certificationStatus: 'MAA Gold Certified (Cross-AD & Cross-Region)',
    topologySummary:
      'Primary Autonomous Container Database (ACD) replicated via Autonomous Data Guard to a local and/or remote peer standby ACD hosted on independent dedicated Exadata infrastructure.',
    bomChangeSummary:
      'Adds a standby ACD on a peer AVMC (and a second dedicated Exadata footprint if suitable capacity is not already present) plus standby database base ECPUs matching primary base ECPUs.',
    metersAffected: [
      'Peer Dedicated Exadata Infrastructure (if new site footprint needed)',
      'Peer AVMC Reserved Capacity (40 ECPUs/node floor, 6.61 TB storage floor)',
      '+1× Primary Base Autonomous ECPUs per Standby Peer',
    ],
    placementNotes:
      'Supports local (cross-AD), remote (cross-region), or dual local + remote standby containers. Price a new infrastructure footprint only when spare peer capacity is unavailable.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Dedicated_Topologies_b5b2478f.png',
    diagramLabel: 'Shown in Autonomous Dedicated Overview (Panel 2: Gold)',
    sla: {
      localHaRto: '< 10 sec',
      regionalDrRto: '< 30 sec – < 2 min (Autonomous DG)',
      rpo: 'Zero (local) / Near-Zero (cross-region)',
      plannedMaintenance: 'Zero or near-zero (container switchover)',
      protectionScope: 'Availability domain and regional disasters with automated failover',
    },
    keyTechnologies: ['Autonomous Data Guard', 'Peer AVMC & ACD', 'Application Continuity', 'Automated Failover'],
  },
  {
    id: 'adb-d-platinum-26ai',
    familyId: 'Autonomous-Dedicated',
    name: 'Autonomous Dedicated Platinum with 26ai',
    shortName: 'Platinum — 26ai Autonomous DG',
    tier: 'Platinum',
    certificationStatus: 'MAA Platinum Certified (Oracle AI Database 26ai)',
    topologySummary:
      'Primary and independent peer Autonomous Databases running Oracle AI Database 26ai with Autonomous Data Guard — delivering Platinum availability using the same two-role container footprint as Gold.',
    bomChangeSummary:
      'Preserves the Gold infrastructure, AVMC, and base database ECPU counts (no GoldenGate deployments required), making 26ai the most cost-efficient Platinum path on ADB-D.',
    metersAffected: [
      'Same 2-site Dedicated Infrastructure & AVMC Footprint as Gold',
      'Primary + Standby Base Autonomous ECPUs',
      'Zero additional GoldenGate replication meters required',
    ],
    placementNotes:
      'Oracle officially certifies the 26ai Autonomous Data Guard path for Platinum on ADB-D. Diamond certification on ADB-D is planned.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Dedicated_Topologies_b5b2478f.png',
    diagramLabel: 'Shown in Autonomous Dedicated Overview (Panel 3: Platinum with 26ai)',
    sla: {
      localHaRto: '< 3 sec',
      regionalDrRto: '< 3 sec – < 30 sec (26ai optimized)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero downtime',
      protectionScope: 'Full site/region protection with zero-downtime lifecycle operations',
    },
    keyTechnologies: ['Oracle AI Database 26ai', 'Autonomous Data Guard', 'Transparent Application Continuity'],
  },
  {
    id: 'adb-d-platinum-gg',
    familyId: 'Autonomous-Dedicated',
    name: 'Autonomous Dedicated Platinum with GoldenGate',
    shortName: 'Platinum — Dual Writable + GoldenGate',
    tier: 'Platinum',
    certificationStatus: 'Documented Configurable Architecture',
    topologySummary:
      'Two writable Autonomous databases in Site A and Site B synchronized via OCI GoldenGate, each backed by its own standby container in the peer site.',
    bomChangeSummary:
      'Doubles ACD container count (4 containers: 2 writable + 2 standbys) and base database ECPUs vs Gold, plus adds managed OCI GoldenGate deployment OCPUs and trail storage.',
    metersAffected: [
      '2 Dedicated Infrastructure Footprints & Peer AVMCs',
      '4 Autonomous Container Databases (2 Writable + 2 Standby)',
      '2× Gold Base Autonomous ECPUs',
      'OCI GoldenGate Deployment OCPUs & Trail Storage',
    ],
    placementNotes:
      'Documented by Oracle as a configurable manual GoldenGate architecture. Validate exact replication compatibility and elastic pool billing rules before quoting.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Dedicated_Topologies_b5b2478f.png',
    diagramLabel: 'Shown in Autonomous Dedicated Overview (Panel 4: Platinum with GoldenGate)',
    sla: {
      localHaRto: '< 3 sec',
      regionalDrRto: '< 3 sec (instant active peer)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero downtime (active-peer cutover)',
      protectionScope: 'Multi-region active logical peers plus physical standby protection',
    },
    keyTechnologies: ['Autonomous Dedicated', 'Autonomous Data Guard', 'OCI GoldenGate', 'Dual Writable ACDs'],
  },

  // ── Autonomous Serverless (ADB-S) ────────────────────────────────────────────
  {
    id: 'adb-s-silver',
    familyId: 'Autonomous-Serverless',
    name: 'Autonomous Serverless Silver',
    shortName: 'Silver — Built-in RAC + Backups',
    tier: 'Silver',
    certificationStatus: 'MAA Silver Certified (Default Service Design)',
    topologySummary:
      'Single customer-visible Autonomous Database Serverless instance with built-in Exadata RAC high availability and fully managed automatic backups.',
    bomChangeSummary:
      'Billed on primary base + autoscaled Autonomous ECPUs, primary database storage, and automatic backup storage. Local backup-based DR adds no extra charge beyond backup storage.',
    metersAffected: [
      'Autonomous Serverless Base + Autoscaled ECPUs',
      'Primary Database Storage (TB-month / GB-month)',
      'Automatic Backup Storage',
    ],
    placementNotes:
      'Default serverless tier with zero infrastructure management overhead. Ideal baseline for standard production and dev/test workloads.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Serverless_Topologies_648e8d25.png',
    diagramLabel: 'Shown in Autonomous Serverless Overview (Panel 1: Silver)',
    sla: {
      localHaRto: '< 60 sec (built-in RAC)',
      regionalDrRto: 'Hours (backup restore)',
      rpo: 'Zero (local) / < 15 min (backup)',
      plannedMaintenance: 'Zero downtime (fully managed rolling updates)',
      protectionScope: 'Local compute/storage failures with point-in-time backup recovery',
    },
    keyTechnologies: ['Autonomous Serverless', 'Built-in Exadata RAC', 'Elastic Auto-Scaling', 'Automatic Backups'],
  },
  {
    id: 'adb-s-gold-local',
    familyId: 'Autonomous-Serverless',
    name: 'Autonomous Serverless Gold (Local Peer)',
    shortName: 'Gold — Same-Region Local Peer',
    tier: 'Gold',
    certificationStatus: 'MAA Gold Certified (Local / Cross-AD)',
    topologySummary:
      'Primary Autonomous Serverless database paired with a same-region Autonomous Data Guard local standby providing automatic failover.',
    bomChangeSummary:
      'Adds +1× primary base ECPUs (primary autoscale is excluded from peer billing) and +1× primary billed database storage (total = 2× base ECPUs, 2× primary DB storage).',
    metersAffected: [
      '+1× Primary Base Autonomous ECPUs for Local Peer (autoscale excluded)',
      '+1× Primary Billed Database Storage (Local Peer 1× Multiplier)',
    ],
    placementNotes:
      'Oracle certifies local Gold on ADB-S. Placing the local peer in a separate Availability Domain improves fault isolation where multi-AD regions are available.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Serverless_Topologies_648e8d25.png',
    diagramLabel: 'Shown in Autonomous Serverless Overview (Panel 2: Gold with local peer)',
    sla: {
      localHaRto: '< 10 sec – < 2 min (automatic failover)',
      regionalDrRto: 'N/A (same-region)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero or near-zero (switchover)',
      protectionScope: 'Same-region Availability Domain and local storage/cluster failures',
    },
    keyTechnologies: ['Autonomous Data Guard', 'Automatic Same-Region Failover', 'Built-in RAC'],
  },
  {
    id: 'adb-s-gold-local-remote',
    familyId: 'Autonomous-Serverless',
    name: 'Autonomous Serverless Gold (Local + Remote Peers)',
    shortName: 'Gold — Local + Cross-Region Peers',
    tier: 'Gold',
    certificationStatus: 'Local Gold Certified + Cross-Region DR',
    topologySummary:
      'Combines a same-region local Autonomous Data Guard peer (automatic failover) with an additional cross-region remote standby peer for full regional disaster protection.',
    bomChangeSummary:
      'Adds both peers: +2× primary base ECPUs (total 3× base ECPUs) and +3× primary billed DB storage (+1× local, +2× remote → total 4× primary DB storage), plus separate replicated backup meter.',
    metersAffected: [
      'Total 3× Primary Base ECPUs (Primary + Local Peer + Remote Peer)',
      'Total 4× Primary DB Storage (1× Primary + 1× Local + 2× Remote)',
      'Cross-Region Replicated Backup Storage Meter',
    ],
    placementNotes:
      'Provides both rapid same-region automatic failover and full regional disaster recovery. Platinum and Diamond certifications for ADB-S are planned.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Serverless_Topologies_648e8d25.png',
    diagramLabel: 'Shown in Autonomous Serverless Overview (Panel 3: Gold with local & remote peers)',
    sla: {
      localHaRto: '< 10 sec – < 2 min (local automatic failover)',
      regionalDrRto: '< 15 min (cross-region role transition)',
      rpo: 'Zero (local) / < 1 min (remote)',
      plannedMaintenance: 'Zero or near-zero',
      protectionScope: 'Availability Domain failures AND full OCI region outages',
    },
    keyTechnologies: ['Autonomous Data Guard (Local + Remote)', 'Built-in RAC', 'Cross-Region Replication'],
  },
  {
    id: 'adb-s-remote-only',
    familyId: 'Autonomous-Serverless',
    name: 'Autonomous Serverless (Remote Standby Only)',
    shortName: 'Cross-Region Remote Standby Only',
    tier: 'Gold',
    certificationStatus: 'Supported (Cross-Region Gold Certification Planned)',
    topologySummary:
      'Primary Autonomous Serverless database protected directly by a cross-region Autonomous Data Guard standby in a second OCI region without a local peer.',
    bomChangeSummary:
      'Adds +1× primary base ECPUs (total 2× base ECPUs) and +2× primary billed database storage (remote peer 2× Oracle billing multiplier → total 3× primary DB storage).',
    metersAffected: [
      'Total 2× Primary Base ECPUs (Primary + Remote Peer)',
      'Total 3× Primary DB Storage (1× Primary + 2× Remote Multiplier)',
      'Cross-Region Data Guard Network / Backup Meters',
    ],
    placementNotes:
      'Supported cross-region DR pattern when regional isolation is prioritized over same-region automatic failover. Official cross-region Gold certification is on Oracle’s roadmap.',
    diagramUrl: '/assets/aistudio/OCI_Autonomous_Serverless_Topologies_648e8d25.png',
    diagramLabel: 'Shown in Autonomous Serverless Overview (Panel 4: Only a remote standby)',
    sla: {
      localHaRto: '< 60 sec (built-in RAC)',
      regionalDrRto: '< 15 min (cross-region failover)',
      rpo: '< 1 min (cross-region async)',
      plannedMaintenance: 'Zero downtime (primary rolling)',
      protectionScope: 'Regional outages with lower compute overhead than 3-copy peer design',
    },
    keyTechnologies: ['Cross-Region Autonomous Data Guard', 'Built-in RAC'],
  },
  {
    id: 'adb-s-backup-dr',
    familyId: 'Autonomous-Serverless',
    name: 'Autonomous Serverless Backup-Based Regional DR',
    shortName: 'Backup-Based Regional DR',
    tier: 'Hybrid / DR',
    certificationStatus: 'Restore-Based DR Option under Silver Baseline',
    topologySummary:
      'Primary Autonomous Serverless database replicates automatic backups to a remote OCI region; remote database compute is only instantiated upon DR activation.',
    bomChangeSummary:
      'Charges 2× replicated backup storage with zero continuously provisioned standby compute. Standby database ECPUs and storage are billed only when activated during DR tests or real failovers.',
    metersAffected: [
      'Primary Autonomous Serverless Base + Autoscale ECPUs & DB Storage',
      '2× Cross-Region Replicated Backup Storage',
      'Zero Idle Standby Compute (billed only upon DR activation)',
    ],
    placementNotes:
      'Cost-optimized regional DR pattern for Tier-2 / non-mission-critical workloads that tolerate restore-based RTOs.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramLabel: 'Shown in Additional Topologies (Panel 4: ADB-S backup-based regional DR)',
    sla: {
      localHaRto: '< 60 sec (built-in RAC)',
      regionalDrRto: 'Hours (cross-region backup restore)',
      rpo: '< 15 min – Hours (last backup copy)',
      plannedMaintenance: 'Zero downtime (primary managed)',
      protectionScope: 'Regional disaster survivability with minimal standby cost',
    },
    keyTechnologies: ['Cross-Region Backup Replication', 'Autonomous Serverless', 'On-Demand DR Instantiation'],
  },

  // ── Base Database Service (BaseDB) ───────────────────────────────────────────
  {
    id: 'basedb-bronze',
    familyId: 'Base-DB',
    name: 'BaseDB Bronze (Single-Node VM)',
    shortName: 'Bronze — Single-Node VM',
    tier: 'Bronze',
    certificationStatus: 'MAA Bronze (Reevaluation Planned for Non-RAC)',
    topologySummary:
      'Single-node VM Database System on OCI Block Storage protected via automated backups to Autonomous Recovery Service or Object Storage.',
    bomChangeSummary:
      '1 DB system, 1 VM compute allocation (ECPU or legacy OCPU), database block storage + VPU performance units, and backup retention storage.',
    metersAffected: [
      'BaseDB Compute (B111588 ECPU-hr or Legacy OCPU-hr)',
      'Block Storage & VPU Performance (B111584 GB-month)',
      'Autonomous Recovery Service / Object Storage Backups',
    ],
    placementNotes:
      'Entry architecture for dev, test, and non-critical workloads. Single-node ECPU shape restrictions apply when migrating to RAC.',
    diagramUrl: '/assets/aistudio/OCI_BaseDB_Topologies_d01ece88.png',
    diagramLabel: 'Shown in BaseDB Overview (Panel 1: BaseDB Bronze)',
    sla: {
      localHaRto: 'Minutes to Hours (VM restart / restore)',
      regionalDrRto: 'Hours to Days',
      rpo: '< 15 min (Recovery Service) / Backup window',
      plannedMaintenance: 'Downtime during patching & upgrades',
      protectionScope: 'Backup-and-restore recovery for single-instance databases',
    },
    keyTechnologies: ['OCI Base Database VM', 'Block Volume Storage', 'Flashback & RMAN / Recovery Service'],
  },
  {
    id: 'basedb-silver-rac',
    familyId: 'Base-DB',
    name: 'BaseDB Silver with RAC (2-Node Cluster)',
    shortName: 'Silver — 2-Node RAC',
    tier: 'Silver',
    certificationStatus: 'MAA Silver Certified (RAC-Eligible Shapes)',
    topologySummary:
      'One 2-node Real Application Clusters (RAC) VM DB system sharing database block storage, surviving single VM node failure without interruption.',
    bomChangeSummary:
      'Doubles compute to 2 VM nodes within 1 DB system while counting shared database block storage once. Requires Extreme Performance (License Included) or eligible RAC BYOL rights.',
    metersAffected: [
      '2× VM Compute Nodes (RAC-eligible OCPU/ECPU shape)',
      '1× Shared Block Storage Allocation (counted once per RAC system)',
      'Extreme Performance Edition or RAC BYOL Entitlement',
    ],
    placementNotes:
      'Choose a RAC-eligible VM shape and region. A VM node can fail or undergo rolling patching while the database stays online on the surviving node.',
    diagramUrl: '/assets/aistudio/OCI_BaseDB_Topologies_d01ece88.png',
    diagramLabel: 'Shown in BaseDB Overview (Panel 2: BaseDB Silver with RAC)',
    sla: {
      localHaRto: '< 60 sec (RAC node failover)',
      regionalDrRto: 'Hours (backup restore)',
      rpo: 'Zero (node failure) / < 15 min (backup)',
      plannedMaintenance: 'Zero downtime (rolling RAC node patching)',
      protectionScope: 'Single VM / compute host failure within the primary AD',
    },
    keyTechnologies: ['2-Node Oracle RAC', 'Shared OCI Block Storage', 'Rolling Patching'],
  },
  {
    id: 'basedb-silver-dg',
    familyId: 'Base-DB',
    name: 'BaseDB Silver with Local Data Guard',
    shortName: 'Silver — Single-Node + Local DG',
    tier: 'Silver',
    certificationStatus: 'Documented Design (Reevaluation Planned for Non-RAC)',
    topologySummary:
      'One single-node primary VM DB system paired with an independent local single-node standby VM DB system via Oracle Data Guard in the same region.',
    bomChangeSummary:
      'Adds +1 independent DB system (2× compute VMs and 2× independent block storage allocations), redo transport path, and optional failover observer VM. Enterprise Edition or higher.',
    metersAffected: [
      '2× Single-Node DB Systems (Primary + Standby VM Compute)',
      '2× Independent Block Storage Allocations',
      'Optional Self-Managed Observer Compute VM',
      'Enterprise Edition (Standard DG) or Extreme Performance (ADG)',
    ],
    placementNotes:
      'Provides full storage and Availability Domain isolation compared to single-AD RAC, while maintaining Enterprise Edition license eligibility for standard Data Guard.',
    diagramUrl: '/assets/aistudio/OCI_BaseDB_Topologies_d01ece88.png',
    diagramLabel: 'Shown in BaseDB Overview (Panel 3: BaseDB Silver with Data Guard)',
    sla: {
      localHaRto: '< 60 sec – < 5 min (Data Guard failover)',
      regionalDrRto: 'N/A (same region) / < 5 min if remote',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Near-zero (Data Guard switchover)',
      protectionScope: 'VM, storage volume, and Availability Domain failure isolation',
    },
    keyTechnologies: ['Oracle Data Guard', 'Independent Block Volumes', 'Fast-Start Failover Observer'],
  },
  {
    id: 'basedb-gold',
    familyId: 'Base-DB',
    name: 'BaseDB Gold (2-Node RAC + Active Data Guard)',
    shortName: 'Gold — 2×2 RAC + Active Data Guard',
    tier: 'Gold',
    certificationStatus: 'MAA Gold Documented (Platinum & Diamond N/A on BaseDB)',
    topologySummary:
      'Symmetric 2-node RAC primary DB system paired with an independent 2-node RAC standby DB system via Active Data Guard across ADs or OCI regions.',
    bomChangeSummary:
      '2 DB systems, 4 total VM nodes (4× Bronze compute), 2 shared block storage allocations, cross-region redo networking, observer VM, and Extreme Performance / BYOL RAC + ADG entitlements.',
    metersAffected: [
      '2 DB Systems / 4 Total RAC VM Compute Nodes',
      '2× Shared Block Storage Allocations (Primary + Standby)',
      'Cross-Region Redo Transport & Observer Compute',
      'Extreme Performance Edition (RAC + Active Data Guard)',
    ],
    placementNotes:
      'Highest availability tier available on Base Database Service. Workloads requiring Platinum or Diamond MAA should transition to ExaDB-D or Autonomous Dedicated.',
    diagramUrl: '/assets/aistudio/OCI_BaseDB_Topologies_d01ece88.png',
    diagramLabel: 'Shown in BaseDB Overview (Panel 4: BaseDB Gold)',
    sla: {
      localHaRto: '< 10 sec (local RAC)',
      regionalDrRto: '< 30 sec – < 2 min (ADG FSFO)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero or near-zero (rolling + switchover)',
      protectionScope: 'Node, storage, Availability Domain, and full region outages',
    },
    keyTechnologies: ['2×2 Oracle RAC', 'Active Data Guard', 'Fast-Start Failover', 'Block Corruption Auto-Repair'],
  },

  // ── Exascale Shared (ExaDB-XS) ───────────────────────────────────────────────
  {
    id: 'exadb-xs-single',
    familyId: 'ExaDB-XS',
    name: 'ExaDB-XS Single-Node (Bronze Entry)',
    shortName: 'Single-Node — Entry Shape',
    tier: 'Bronze',
    certificationStatus: 'Provisionable Entry Shape (MAA Guidance Starts at Silver)',
    topologySummary:
      'Single Exascale VM with local filesystem and one Exascale database storage vault, protected by managed backup and restore.',
    bomChangeSummary:
      '1 VM with minimum 8 reserved RDMA ECPUs, enabled DB ECPUs, 220 GB (26ai) or 260 GB (19c) minimum VM filesystem, and 300 GB minimum database storage vault.',
    metersAffected: [
      'Exascale Reserved RDMA Infrastructure ECPU-hours (min 8/VM)',
      'Exascale Enabled Database ECPU-hours (LI or BYOL)',
      'VM Filesystem Storage (min 220 GB on 26ai)',
      'Exascale Database Storage Vault (min 300 GB)',
    ],
    placementNotes:
      'Eliminates full dedicated Exadata rack entry cost for smaller databases. Oracle recommends starting production MAA architectures at 2-node RAC Silver.',
    diagramUrl: '/assets/aistudio/OCI_Exascale_Shared_Topologies_0368d60f.png',
    diagramLabel: 'Shown in Exascale Shared Overview (Panel 1: Single-node)',
    sla: {
      localHaRto: 'Minutes to Hours',
      regionalDrRto: 'Hours (backup restore)',
      rpo: '< 15 min (Recovery Service)',
      plannedMaintenance: 'Downtime during single-VM maintenance',
      protectionScope: 'Hyper-elastic Exadata storage performance with backup recovery',
    },
    keyTechnologies: ['Exadata Exascale Vault', 'RDMA Storage Grid', 'Autonomous Recovery Service'],
  },
  {
    id: 'exadb-xs-silver',
    familyId: 'ExaDB-XS',
    name: 'ExaDB-XS Silver (2-Node RAC Cluster)',
    shortName: 'Silver — 2-Node Exascale RAC',
    tier: 'Silver',
    certificationStatus: 'MAA Silver Certified',
    topologySummary:
      'Two-node RAC VM cluster on shared Exadata Exascale infrastructure backed by a shared high-performance database storage vault and managed backups.',
    bomChangeSummary:
      '2 VMs (16 min reserved RDMA ECPUs, separate enabled DB ECPUs, 2× per-VM filesystems) plus 1 cluster database storage vault (300 GB min) and optional flash cache.',
    metersAffected: [
      '2× Reserved RDMA ECPU Allocations (min 16 total)',
      '2× Enabled Database ECPU Allocations',
      '2× Per-VM Filesystem GB-month',
      '1× Exascale Database Storage Vault (+ Optional Smart Flash)',
    ],
    placementNotes:
      'Metered completely elastically without purchasing physical database or storage servers. Vault is sized for the cluster with optional flash and managed backup.',
    diagramUrl: '/assets/aistudio/OCI_Exascale_Shared_Topologies_0368d60f.png',
    diagramLabel: 'Shown in Exascale Shared Overview (Panel 2: ExaDB-XS Silver)',
    sla: {
      localHaRto: '< 60 sec (RAC node failover)',
      regionalDrRto: 'Hours (backup restore)',
      rpo: 'Zero (local) / < 15 min (backup)',
      plannedMaintenance: 'Zero downtime (rolling RAC updates)',
      protectionScope: 'VM node failures and shared Exascale storage resilience',
    },
    keyTechnologies: ['ExaDB-XS 2-Node RAC', 'Exascale Database Vault', 'RDMA Compute & Storage'],
  },
  {
    id: 'exadb-xs-gold',
    familyId: 'ExaDB-XS',
    name: 'ExaDB-XS Gold (Cross-Region RAC + ADG)',
    shortName: 'Gold — Cross-Region RAC + ADG',
    tier: 'Gold',
    certificationStatus: 'MAA Gold Cross-Region Certified (Platinum/Diamond Planned)',
    topologySummary:
      'Primary 2-node Exascale RAC cluster paired with an independent symmetric 2-node Exascale RAC standby cluster in a peer region via Active Data Guard.',
    bomChangeSummary:
      'Doubles Exascale meters: +1 VM cluster (4 total VMs, 2× reserved RDMA ECPUs, 2× enabled DB ECPUs, 4× VM filesystems, 2× database storage vaults) plus cross-region redo networking.',
    metersAffected: [
      '2 Exascale VM Clusters (4 Total RAC VMs)',
      '2× Reserved RDMA & Enabled DB ECPUs',
      '4× Per-VM Filesystems & 2× Database Storage Vaults',
      'Cross-Region Active Data Guard Redo Transport',
    ],
    placementNotes:
      'Verify Availability Domain availability in target regions (current regional docs list one ExaDB-XS AD per multi-AD region, favoring cross-region Gold).',
    diagramUrl: '/assets/aistudio/OCI_Exascale_Shared_Topologies_0368d60f.png',
    diagramLabel: 'Shown in Exascale Shared Overview (Panel 3: ExaDB-XS Gold)',
    sla: {
      localHaRto: '< 10 sec',
      regionalDrRto: '< 30 sec (Active Data Guard)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero or near-zero',
      protectionScope: 'VM, cluster, and full OCI regional disaster protection without rack lock-in',
    },
    keyTechnologies: ['ExaDB-XS RAC', 'Active Data Guard', 'Dual Exascale Vaults', 'Fast-Start Failover'],
  },

  // ── Additional & Hybrid Topologies ───────────────────────────────────────────
  {
    id: 'exascale-on-exadb-d',
    familyId: 'Additional',
    name: 'Exascale Storage on Dedicated Exadata',
    shortName: 'Exascale Storage on ExaDB-D',
    tier: 'Hybrid / DR',
    certificationStatus: 'Follows ExaDB-D Tier Rules (X8M+ & 26ai)',
    topologySummary:
      'Dedicated ExaDB-D VM cluster provisioned with Exascale intelligent storage pools and thin cloning on eligible dedicated Exadata hardware, with optional Data Guard peer cluster.',
    bomChangeSummary:
      'Preserves the exact dedicated Exadata infrastructure and enabled database ECPU billing model. Oracle lists no additional surcharge for enabling Exascale storage on eligible dedicated infrastructure.',
    metersAffected: [
      'Dedicated Exadata DB & Storage Servers (Unchanged)',
      'Enabled Database ECPU-hours (Unchanged)',
      'Zero Exascale Storage Surcharge on Dedicated Exadata',
    ],
    placementNotes:
      'Requires eligible X8M or newer dedicated Exadata hardware and Oracle AI Database 26ai software. Delivers instant thin clones and simplified storage pooling at zero license surcharge.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramLabel: 'Shown in Additional Topologies (Panel 1: Exascale on dedicated Exadata)',
    sla: {
      localHaRto: 'Matches ExaDB-D Silver / Gold / Platinum',
      regionalDrRto: 'Matches chosen peer Data Guard tier',
      rpo: 'Matches chosen Data Guard protection mode',
      plannedMaintenance: 'Zero downtime (rolling RAC)',
      protectionScope: 'Dedicated Exadata isolation with Exascale thin cloning & storage agility',
    },
    keyTechnologies: ['ExaDB-D X8M/X11M', 'Exascale Storage Pools', 'Oracle AI Database 26ai', 'Thin Clones'],
  },
  {
    id: 'mixed-exadb-d-xs',
    familyId: 'Additional',
    name: 'Mixed ExaDB-D & ExaDB-XS (Cross-Service Data Guard)',
    shortName: 'Mixed ExaDB-D + ExaDB-XS DG',
    tier: 'Hybrid / DR',
    certificationStatus: 'Supported Cross-Service Data Guard Pattern',
    topologySummary:
      'Pairs a Dedicated Exadata (ExaDB-D) primary RAC VM cluster with an elastic Exascale Shared (ExaDB-XS) standby RAC cluster via Data Guard — or reverses the roles.',
    bomChangeSummary:
      'Quote each site on its own meter basis: Primary uses dedicated rack servers + ECPUs, while the ExaDB-XS standby avoids provisioning a second dedicated Exadata rack footprint.',
    metersAffected: [
      'Site A: Dedicated ExaDB-D Infrastructure + Enabled ECPUs',
      'Site B: ExaDB-XS Reserved RDMA ECPUs + Enabled DB ECPUs + Vault (No 2nd Rack)',
      'Cross-Region Redo Transport & Failover Observer',
    ],
    placementNotes:
      'Dramatically reduces DR fixed infrastructure cost for smaller production footprints that still want Exadata parity on failover. Size the XS standby for full production load after role transition.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramLabel: 'Shown in Additional Topologies (Panel 2: Mixed ExaDB-D and ExaDB-XS)',
    sla: {
      localHaRto: '< 10 sec (RAC on both sides)',
      regionalDrRto: '< 30 sec – < 2 min (Cross-Service DG)',
      rpo: 'Zero or near-zero',
      plannedMaintenance: 'Zero or near-zero',
      protectionScope: 'Regional DR with Exadata storage parity at elastic DR cost',
    },
    keyTechnologies: ['Cross-Service Data Guard', 'ExaDB-D Primary', 'ExaDB-XS Standby Vault'],
  },
  {
    id: 'aurous-refreshable',
    familyId: 'Additional',
    name: 'Aurous / Refreshable PDB or Clone Copy',
    shortName: 'Aurous — Refreshable Copy',
    tier: 'Hybrid / DR',
    certificationStatus: 'OCI Cloud Adoption Framework DR Pattern',
    topologySummary:
      'Production PDB or Autonomous Database periodically refreshes a target refreshable PDB or Autonomous clone across regions for scheduled-RPO disaster recovery or read/test offload.',
    bomChangeSummary:
      'Requires target compute and database storage capacity plus refresh network transfer (using local/remote Autonomous refreshable clone billing where applicable), without continuous Active Data Guard licensing.',
    metersAffected: [
      'Source Database Compute & Storage',
      'Target Refreshable PDB / Autonomous Clone Compute & Storage',
      'Periodic Refresh Cross-Region Network Transfer',
    ],
    placementNotes:
      'Documented in the OCI Cloud Adoption Framework as the Aurous pattern (distinct from the core 5-tier Bronze–Diamond MAA matrix). Recovery point strictly follows the last successful refresh interval.',
    diagramUrl: '/assets/aistudio/OCI_Additional_Topologies_557f5363.png',
    diagramLabel: 'Shown in Additional Topologies (Panel 5: Aurous with a refreshable copy)',
    sla: {
      localHaRto: 'Matches source tier',
      regionalDrRto: 'Minutes (open refreshable clone read-write)',
      rpo: 'Refresh interval (e.g. 5 min – hours)',
      plannedMaintenance: 'Independent source/target windows',
      protectionScope: 'Cost-conscious regional DR & reporting copy for relaxed RPO targets',
    },
    keyTechnologies: ['Refreshable PDB', 'Autonomous Refreshable Clone', 'OCI Cloud Adoption Framework'],
  },
];

export const MAA_TIER_MATRIX: MaaTierComparison[] = [
  {
    tier: 'Bronze',
    targetWorkloads: 'Dev, Test, Non-Critical Prod',
    localHaRto: 'Minutes – Hours',
    regionalDrRto: 'Hours – Days',
    rpo: '< 15 min (Recovery Service)',
    plannedDowntime: 'Downtime during patching',
    coreTechnologies: 'Single-instance DB, RMAN / Recovery Service backups, Flashback',
    ociServices: 'BaseDB Single-Node, ExaDB-XS Single-Node',
  },
  {
    tier: 'Silver',
    targetWorkloads: 'Departmental & Standard Production',
    localHaRto: '< 60 sec',
    regionalDrRto: 'Hours (backup) / < 5 min (local DG)',
    rpo: 'Zero (local HA) / < 15 min (DR)',
    plannedDowntime: 'Zero (rolling RAC patching)',
    coreTechnologies: 'Oracle RAC or Single-Instance + Local Data Guard, Automated Backups',
    ociServices: 'ExaDB-D, ADB-D, ADB-S, BaseDB, ExaDB-XS',
  },
  {
    tier: 'Gold',
    targetWorkloads: 'Mission-Critical Enterprise Workloads',
    localHaRto: '< 10 sec',
    regionalDrRto: '< 30 sec (FSFO)',
    rpo: 'Zero (Sync) / Near-Zero (Async)',
    plannedDowntime: 'Zero or near-zero',
    coreTechnologies: 'RAC + Active Data Guard (or Autonomous DG) + Fast-Start Failover',
    ociServices: 'ExaDB-D, ADB-D, ADB-S (Local), BaseDB, ExaDB-XS',
  },
  {
    tier: 'Platinum',
    targetWorkloads: 'Extreme Mission-Critical Systems',
    localHaRto: '< 3 sec',
    regionalDrRto: '< 3 sec (26ai ADG / GG)',
    rpo: 'Zero or near-zero',
    plannedDowntime: 'Zero downtime (online upgrades)',
    coreTechnologies: 'Exadata + Oracle AI DB 26ai Active Data Guard OR Dual-Writable + GoldenGate',
    ociServices: 'ExaDB-D, ADB-D (ExaDB-XS & ADB-S planned)',
  },
  {
    tier: 'Diamond',
    targetWorkloads: 'Global Continuous Active-Active',
    localHaRto: '< 3 sec (transparent)',
    regionalDrRto: 'Zero / < 3 sec (multi-active)',
    rpo: 'Zero',
    plannedDowntime: 'Zero downtime across stack',
    coreTechnologies: 'Exadata + 26ai RAC + ADG + GoldenGate 26ai OR Globally Distributed DB w/ Raft',
    ociServices: 'ExaDB-D (ADB-D, ADB-S, ExaDB-XS planned)',
  },
];

export const BOM_METER_RULES: BomMeterRule[] = [
  {
    deployment: 'ExaDB-D',
    lineItem: 'Exadata Infrastructure',
    meter: 'Hosted DB & Storage Server-hour',
    sizingRule: 'Dedicated footprint per site (X11M/X11MV minimum: 2 DB servers + 3 storage servers).',
  },
  {
    deployment: 'ExaDB-D',
    lineItem: 'Database Compute',
    meter: 'Enabled ECPU-hour',
    sizingRule: 'Priced separately from infrastructure by license model (LI / BYOL). Standby on existing rack still consumes ECPU headroom.',
  },
  {
    deployment: 'ExaDB-D + Exascale',
    lineItem: 'Exascale Storage on Dedicated',
    meter: 'Included in Dedicated Footprint',
    sizingRule: 'No additional surcharge on eligible X8M+ dedicated Exadata with Oracle AI Database 26ai.',
  },
  {
    deployment: 'ADB-D',
    lineItem: 'Dedicated Infra + Autonomous Compute',
    meter: 'Hosted Infra + Autonomous ECPU-hr',
    sizingRule: 'Primary bills base + autoscale ECPUs; each Autonomous Data Guard standby peer bills primary base ECPUs.',
  },
  {
    deployment: 'ADB-S',
    lineItem: 'Primary & Peer Compute / Storage',
    meter: 'Autonomous ECPU-hr & TB/GB-month',
    sizingRule: 'Each peer adds 1× primary base ECPUs. Local peer adds 1× DB storage; remote peer adds 2× DB storage; backup DR bills 2× backup storage.',
  },
  {
    deployment: 'BaseDB',
    lineItem: 'Database Compute & Block Storage',
    meter: 'ECPU/OCPU-hr & GB-month + VPUs',
    sizingRule: 'Sum compute by VM node across primary and standby systems. RAC shares 1× storage per system; standby provisions separate storage.',
  },
  {
    deployment: 'ExaDB-XS',
    lineItem: 'RDMA Infra, DB Compute & Vaults',
    meter: 'Reserved ECPU-hr, Enabled ECPU-hr, GB-mo',
    sizingRule: 'Separate reserved RDMA and enabled DB ECPU meters (min 8/VM), per-VM filesystem (min 220 GB 26ai), and per-cluster vault (min 300 GB).',
  },
  {
    deployment: 'Gold & Above',
    lineItem: 'Redo Transport & Failover Observer',
    meter: 'Network Egress GB & Observer Compute-hr',
    sizingRule: 'Size from redo rate and transport mode; add observer compute if self-managed plus DNS/traffic steering.',
  },
  {
    deployment: 'GoldenGate Paths',
    lineItem: 'Logical Bidirectional Replication',
    meter: 'OCI GoldenGate OCPU-hr & Trail Storage',
    sizingRule: 'Price deployments, autoscale, trail storage, metrics, and network separately from writable database peer capacity.',
  },
  {
    deployment: 'All Deployments',
    lineItem: 'Backups & Licensing Basis',
    meter: 'Recovery Service / Object Storage & LI/BYOL',
    sizingRule: 'Verify Enterprise vs Extreme Performance (RAC / Active Data Guard) and GoldenGate entitlements alongside backup retention policies.',
  },
];

export const ORACLE_MAA_SOURCES: OracleReference[] = [
  {
    title: 'OCI MAA Certification & Topologies (26ai)',
    supports: 'Service matrix, BaseDB RAC alternatives, Gold, Platinum, and Diamond patterns.',
    url: 'https://docs.oracle.com/en/database/oracle/oracle-database/26/haovw/overview-oracle-ai-database-cloud-best-practices.html',
  },
  {
    title: 'MAA Five-Tier Reference Architectures',
    supports: 'Official Bronze, Silver, Gold, Platinum, and Diamond architecture definitions.',
    url: 'https://docs.oracle.com/en/database/oracle/oracle-database/26/haiad/maa_overview.html',
  },
  {
    title: 'MAA Diamond Reference Architecture',
    supports: 'Exadata with GoldenGate 26ai and Globally Distributed AI Database with Raft.',
    url: 'https://docs.oracle.com/en/database/oracle/oracle-database/26/haiad/maa_diamond.html',
  },
  {
    title: 'Cross-Service Data Guard (ExaDB-D & ExaDB-XS)',
    supports: 'Mixing Dedicated Exadata and Exascale Shared across primary and standby.',
    url: 'https://docs.oracle.com/en/engineered-systems/exadata-cloud-service/ecscm/cross-service-data-guard.html',
  },
  {
    title: 'Autonomous Dedicated Availability & Billing',
    supports: 'Symmetric standby sizing, base ECPU peer billing, and GoldenGate designs.',
    url: 'https://docs.oracle.com/en/cloud/paas/autonomous-database/dedicated/adbaa/billing-autonomous-ai-database-on-dedicated-exadata.html',
  },
  {
    title: 'Autonomous Serverless Feature Billing',
    supports: 'Primary, local/remote Data Guard storage multipliers, backup DR, and clone metering.',
    url: 'https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/autonomous-features-billing.html',
  },
  {
    title: 'ExaDB-XS Capacity Limits & Minimums',
    supports: 'Reserved ECPU, VM filesystem (220 GB 26ai), and 300 GB storage vault minimums.',
    url: 'https://docs.oracle.com/en/engineered-systems/exadata-database-exascale/exdxs/exaxs-capacity-limits.html',
  },
  {
    title: 'OCI Cloud Adoption Framework — Disaster Recovery',
    supports: 'Aurous refreshable PDB and Autonomous refreshable clone recovery patterns.',
    url: 'https://docs.oracle.com/en-us/iaas/Content/cloud-adoption-framework/disaster-recovery.htm',
  },
];

export function getFamilyForInfraModel(model: InfraModel): TopologyFamilyId {
  switch (model) {
    case 'ExaCS-Dedicated':
    case 'ExaCS-Dedicated-MV':
      return 'ExaCS-Dedicated';
    case 'Autonomous-Dedicated':
      return 'Autonomous-Dedicated';
    case 'Autonomous-Serverless':
      return 'Autonomous-Serverless';
    case 'Base-DB':
      return 'Base-DB';
    default:
      return 'ExaCS-Dedicated';
  }
}

export function getTopologyById(id: string | null): MaaTopologySpec | undefined {
  if (!id || id === 'none') return undefined;
  return MAA_TOPOLOGIES.find((t) => t.id === id);
}
