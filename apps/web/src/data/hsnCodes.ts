export type CodeKind = 'HSN' | 'SAC';

export interface HsnSacSuggestion {
  code: string;
  kind: CodeKind;
  title: string;
  category: string;
  gstRate: number;
  keywords: string[];
}

// Combined real Indian CBIC GST HSN (Goods / Truck & Auto Parts) & SAC (Workshop / Labour / Services) codes.
// Note: Verify exact 8-digit HSN / 6-digit SAC & latest CBIC GST notifications for GSTR-1 filing.
export const TRUCK_AUTO_HSN_SAC_CODES: HsnSacSuggestion[] = [
  // ===== SAC CODES (Services: Repair, Labour, Fitting, Welding, Job Work, Freight) =====
  { code: '998714', kind: 'SAC', title: 'Truck & Motor Vehicle Repair, Servicing, Labour, Fitting & Welding', category: 'Service', gstRate: 18, keywords: ['service', 'repair', 'labour', 'labor', 'fitting', 'welding', 'maintenance', 'workshop', 'garage', 'mechanic', 'greasing', 'oil change', 'washing', 'alignment', 'balancing', 'wiring work', 'denting', 'painting', 'towing', 'recovery', 'breakdown', 'sac'] },
  { code: '998719', kind: 'SAC', title: 'Repair & Maintenance of Other Machinery & Equipment', category: 'Service', gstRate: 18, keywords: ['machine repair', 'compressor repair', 'pump repair', 'fip calibration', 'turbo repair', 'service', 'sac'] },
  { code: '998729', kind: 'SAC', title: 'Other Maintenance & Repair Services (Residual)', category: 'Service', gstRate: 18, keywords: ['repair', 'maintenance', 'misc service', 'sac'] },
  { code: '9988', kind: 'SAC', title: 'Job Work / Lathe Machining / Metal Fabrication (Customer Material)', category: 'Job Work', gstRate: 18, keywords: ['job work', 'lathe', 'machining', 'turning', 'drilling', 'boring', 'fabrication', 'welding job', 'grinding', 'sac'] },
  { code: '996511', kind: 'SAC', title: 'Road Goods Transport / Delivery / Freight Charges', category: 'Transport', gstRate: 5, keywords: ['freight', 'transport', 'delivery', 'cartage', 'bhada', 'gta', 'tempo', 'shipping', 'sac'] },
  { code: '996791', kind: 'SAC', title: 'Cargo Handling, Loading & Unloading Charges', category: 'Handling', gstRate: 18, keywords: ['loading', 'unloading', 'hamali', 'handling', 'crane', 'sac'] },
  { code: '996111', kind: 'SAC', title: 'Wholesale Trade / Commission / Agency Services', category: 'Commission', gstRate: 18, keywords: ['commission', 'brokerage', 'agency', 'service charge', 'sac'] },
  { code: '998346', kind: 'SAC', title: 'Vehicle Testing, Inspection & Technical Certification', category: 'Inspection', gstRate: 18, keywords: ['inspection', 'testing', 'checking', 'scan', 'diagnostic', 'fitness', 'pollution', 'sac'] },

  // ===== HSN CODES (Goods: Truck & Commercial Auto Spare Parts) =====
  // Chapter 8708 — Parts & Accessories of Motor Vehicles (Trucks/HCV/LCV)
  { code: '87083000', kind: 'HSN', title: 'Brakes & Servo-brakes (Brake Pads, Shoes, Drums, Liners, Pedal Kit)', category: 'Brakes', gstRate: 18, keywords: ['brake', 'pad', 'shoe', 'drum', 'liner', 'lining', 'disc', 'caliper', 'cylinder', 'booster', 'chamber', 'air brake', 'pedal', 'pedal kit'] },
  { code: '87084000', kind: 'HSN', title: 'Gearboxes & Gearbox Parts', category: 'Transmission', gstRate: 18, keywords: ['gear', 'gearbox', 'transmission', 'synchro', 'shaft', 'shift', 'lever'] },
  { code: '87085000', kind: 'HSN', title: 'Drive Axles & Differential Parts', category: 'Axle', gstRate: 18, keywords: ['axle', 'differential', 'crown', 'pinion', 'half shaft', 'hub', 'housing'] },
  { code: '87087000', kind: 'HSN', title: 'Road Wheels, Rims & Wheel Accessories', category: 'Wheels', gstRate: 18, keywords: ['wheel', 'rim', 'disc wheel', 'hub cap', 'wheel bolt', 'stud'] },
  { code: '87088000', kind: 'HSN', title: 'Suspension Systems & Shock Absorbers', category: 'Suspension', gstRate: 18, keywords: ['shock', 'absorber', 'suspension', 'damper', 'strut', 'air bag', 'bushing'] },
  { code: '87089100', kind: 'HSN', title: 'Radiators & Radiator Parts', category: 'Cooling', gstRate: 18, keywords: ['radiator', 'intercooler', 'cooling', 'coolant', 'fan', 'core'] },
  { code: '87089200', kind: 'HSN', title: 'Silencers (Mufflers) & Exhaust Pipes', category: 'Exhaust', gstRate: 18, keywords: ['silencer', 'muffler', 'exhaust', 'pipe', 'dholki', 'tail pipe'] },
  { code: '87089300', kind: 'HSN', title: 'Clutches & Clutch Parts (Plate, Pressure, Release)', category: 'Clutch', gstRate: 18, keywords: ['clutch', 'plate', 'pressure', 'flywheel', 'release', 'bearing', 'fork', 'cable'] },
  { code: '87089400', kind: 'HSN', title: 'Steering Wheels, Columns & Steering Boxes', category: 'Steering', gstRate: 18, keywords: ['steering', 'column', 'tie rod', 'drag link', 'ball joint', 'power steering', 'box'] },
  { code: '87081090', kind: 'HSN', title: 'Bumpers & Bumper Parts', category: 'Body', gstRate: 18, keywords: ['bumper', 'front bumper', 'guard', 'grill'] },
  { code: '87082900', kind: 'HSN', title: 'Truck Cabin & Body Parts (Doors, Panels, Fenders)', category: 'Body', gstRate: 18, keywords: ['cabin', 'body', 'door', 'panel', 'fender', 'mudguard', 'bonnet', 'bracket', 'step', 'handle', 'lock', 'hinge'] },
  { code: '87089900', kind: 'HSN', title: 'Other Motor Vehicle Parts (Cam Washer, UJ Cross, King Pin, General)', category: 'General', gstRate: 18, keywords: ['cam', 'washer', 'wiser', 'propeller', 'cross', 'uj', 'yoke', 'king pin', 'kingpin', 'bracket', 'mount', 'cable', 'part', 'spare'] },
  { code: '8708', kind: 'HSN', title: 'Parts & Accessories of Motor Vehicles (4-digit heading)', category: 'General', gstRate: 18, keywords: ['truck', 'auto', 'vehicle', 'tata', 'leyland', 'eicher', 'bharatbenz', 'spare'] },

  // Chapter 8409 — Engine Parts
  { code: '84099990', kind: 'HSN', title: 'Diesel Engine Parts (Piston, Rings, Liner, Valves, Head)', category: 'Engine', gstRate: 18, keywords: ['engine', 'piston', 'ring', 'liner', 'sleeve', 'valve', 'camshaft', 'crankshaft', 'conrod', 'connecting rod', 'cylinder head', 'tappet', 'rocker'] },
  { code: '84099941', kind: 'HSN', title: 'Fuel Injection Equipment Parts (Nozzle, Plunger, Injector)', category: 'Engine', gstRate: 18, keywords: ['injector', 'nozzle', 'plunger', 'delivery valve', 'fuel pump', 'fip', 'diesel'] },
  { code: '8409', kind: 'HSN', title: 'Internal Combustion Engine Parts (4-digit heading)', category: 'Engine', gstRate: 18, keywords: ['engine', 'diesel', 'motor'] },

  // Chapter 8421 — Filters & Water Separators
  { code: '84212300', kind: 'HSN', title: 'Oil Filters & Diesel / Fuel Filters', category: 'Filters', gstRate: 18, keywords: ['oil filter', 'fuel filter', 'diesel filter', 'lube filter', 'filter', 'cartridge', 'spin on'] },
  { code: '84212900', kind: 'HSN', title: 'Water Separator & Fuel-Water Separator Assemblies', category: 'Filters', gstRate: 18, keywords: ['water separator', 'separator', 'saparator', 'saperater', 'bosch', 'filter'] },
  { code: '84213100', kind: 'HSN', title: 'Air Intake Filters (Air Filter Element / Glassy)', category: 'Filters', gstRate: 18, keywords: ['air filter', 'intake', 'element', 'cleaner', 'primary', 'secondary', 'glassy', '1613'] },
  { code: '8421', kind: 'HSN', title: 'Filtering / Purifying Apparatus (4-digit heading)', category: 'Filters', gstRate: 18, keywords: ['filter', 'strainer', 'water separator'] },

  // Chapter 8413 / 8414 — Pumps & Turbo/Compressors
  { code: '84133090', kind: 'HSN', title: 'Fuel, Oil & Water Cooling Pumps for Engines', category: 'Pumps', gstRate: 18, keywords: ['water pump', 'oil pump', 'feed pump', 'fuel pump', 'pump'] },
  { code: '84148090', kind: 'HSN', title: 'Air Compressors & Turbochargers', category: 'Engine', gstRate: 18, keywords: ['turbo', 'turbocharger', 'compressor', 'air compressor', 'head'] },

  // Chapter 8482 / 8483 / 8484 — Bearings, Shafts & Seals
  { code: '84821011', kind: 'HSN', title: 'Ball Bearings (Hub, Clutch, Gearbox)', category: 'Bearings', gstRate: 18, keywords: ['ball bearing', 'bearing', '6205', '6308', 'skf', 'nbc', 'tata bearing'] },
  { code: '84822011', kind: 'HSN', title: 'Tapered Roller Bearings (Wheel Hub / Differential)', category: 'Bearings', gstRate: 18, keywords: ['roller bearing', 'taper', 'hub bearing', 'cone', 'cup', 'bearing'] },
  { code: '84831099', kind: 'HSN', title: 'Crankshafts, Camshafts & Transmission Shafts', category: 'Engine', gstRate: 18, keywords: ['crankshaft', 'camshaft', 'shaft', 'pulley', 'coupling'] },
  { code: '84841090', kind: 'HSN', title: 'Gaskets & Overhaul Gasket Kits', category: 'Seals', gstRate: 18, keywords: ['gasket', 'head gasket', 'packing', 'kit', 'seal kit'] },
  { code: '84842000', kind: 'HSN', title: 'Mechanical Seals & Oil Seals', category: 'Seals', gstRate: 18, keywords: ['oil seal', 'seal', 'hub seal', 'crank seal', 'simmer', 'o-ring'] },

  // Chapter 7318 / 7320 — Fasteners & Leaf Springs
  { code: '73181500', kind: 'HSN', title: 'Screws, Bolts, Hub Bolts & Axle Stud Kits', category: 'Hardware', gstRate: 18, keywords: ['bolt', 'screw', 'hub bolt', 'u-bolt', 'centre bolt', 'fastener', 'axle pkg'] },
  { code: '73181600', kind: 'HSN', title: 'Nuts & Lock Nuts (Iron or Steel)', category: 'Hardware', gstRate: 18, keywords: ['nut', 'lock nut', 'check nut', 'wheel nut', 'castle nut'] },
  { code: '73182200', kind: 'HSN', title: 'Washers & Spring Washers', category: 'Hardware', gstRate: 18, keywords: ['washer', 'spring washer', 'plain washer', 'circlip'] },
  { code: '73201011', kind: 'HSN', title: 'Leaf Springs & Spring Leaves for Trucks (Kamani)', category: 'Suspension', gstRate: 18, keywords: ['leaf spring', 'kamani', 'patta', 'main leaf', 'spring', 'shackle'] },

  // Chapter 85 — Electrical, Lighting, Starting & Batteries
  { code: '85114000', kind: 'HSN', title: 'Starter Motors & Dual Purpose Starter-Generators', category: 'Electrical', gstRate: 18, keywords: ['starter', 'self', 'self starter', 'motor', 'solenoid', 'bendix', 'armature'] },
  { code: '85115000', kind: 'HSN', title: 'Alternators & Generators', category: 'Electrical', gstRate: 18, keywords: ['alternator', 'dynamo', 'generator', 'rectifier', 'regulator', 'cutout'] },
  { code: '85122010', kind: 'HSN', title: 'Headlamps, Tail Lamps, Fog & Indicator Lights', category: 'Electrical', gstRate: 18, keywords: ['headlight', 'headlamp', 'tail light', 'indicator', 'lamp', 'fog light', 'marker', 'led'] },
  { code: '85123010', kind: 'HSN', title: 'Electric Horns & Sound Signalling Equipment', category: 'Electrical', gstRate: 18, keywords: ['horn', 'air horn', 'electric horn', 'buzzer', 'reverse horn'] },
  { code: '85124000', kind: 'HSN', title: 'Windscreen Wipers, Motors & Wiper Blades', category: 'Electrical', gstRate: 18, keywords: ['wiper', 'blade', 'wiper motor', 'wiper arm'] },
  { code: '85071000', kind: 'HSN', title: 'Lead-Acid Automotive / Truck Batteries', category: 'Electrical', gstRate: 18, keywords: ['battery', 'amaron', 'exide', '12v', '24v', 'accumulator'] },
  { code: '85392990', kind: 'HSN', title: 'Automotive Bulbs (H4, H7, 24V / 12V)', category: 'Electrical', gstRate: 18, keywords: ['bulb', 'h4', 'h7', 'halogen', '24v bulb', '12v bulb', 'led bulb'] },
  { code: '85365090', kind: 'HSN', title: 'Switches, Relays, Flashers & Cut-Out Switches', category: 'Electrical', gstRate: 18, keywords: ['switch', 'relay', 'flasher', 'ignition switch', 'combo switch', 'fuse'] },
  { code: '85443000', kind: 'HSN', title: 'Wiring Harness & Ignition Wiring Sets', category: 'Electrical', gstRate: 18, keywords: ['wiring', 'harness', 'cable', 'wire', 'battery cable'] },

  // Chapter 40 — Tyres, Tubes, Belts & Rubber Oil Seals
  { code: '40112010', kind: 'HSN', title: 'New Truck / Bus Radial Tyres (Rubber)', category: 'Tyres', gstRate: 28, keywords: ['tyre', 'tire', 'radial', 'truck tyre', 'apollo', 'mrf', 'ceat', 'jk'] },
  { code: '40131020', kind: 'HSN', title: 'Inner Tubes of Rubber for Trucks & Buses', category: 'Tyres', gstRate: 18, keywords: ['tube', 'inner tube', 'flap', 'valve'] },
  { code: '40103190', kind: 'HSN', title: 'V-Belts, Fan Belts & Timing Belts', category: 'Belts', gstRate: 18, keywords: ['belt', 'fan belt', 'v belt', 'timing belt', 'serpentine', 'poly v'] },
  { code: '40169330', kind: 'HSN', title: 'Rubber Oil Seals (Outer / Inner / Front Oil Seal)', category: 'Rubber', gstRate: 18, keywords: ['oil seal', 'outer', 'inner', 'front oil seal', 'rubber seal', 'hub seal'] },
  { code: '40169390', kind: 'HSN', title: 'Rubber Bushings, Mountings, Washers & Gaskets', category: 'Rubber', gstRate: 18, keywords: ['rubber', 'bush', 'mounting', 'boot', 'pad', 'damper', 'cushion'] },
  { code: '40093100', kind: 'HSN', title: 'Radiator Hoses & Reinforced Rubber Pipes', category: 'Rubber', gstRate: 18, keywords: ['hose', 'radiator hose', 'turbo hose', 'air hose', 'rubber pipe'] },

  // Chapter 27 / 38 — Oils, Gear Oils, Grease & Fluids
  { code: '27101974', kind: 'HSN', title: 'Gear Oil & Transmission Lubricant (80W90 / 85W140)', category: 'Oils', gstRate: 18, keywords: ['gear oil', '80w90', '85w140', 'veedol', 'castrol', 'transmission oil', 'oil'] },
  { code: '27101980', kind: 'HSN', title: 'Engine Oil & Automotive Lubricating Oils (15W40 / CI-4)', category: 'Oils', gstRate: 18, keywords: ['engine oil', 'ci-4', '15w40', 'lubricant', 'castrol', 'valvoline', 'shell', 'mobil', 'servo', 'veedol', 'oil'] },
  { code: '271019', kind: 'HSN', title: 'Petroleum Oils, Engine Oil & Grease (6-digit heading)', category: 'Oils', gstRate: 18, keywords: ['grease', 'oil', 'veedol', 'castrol', 'lubricant'] },
  { code: '27101990', kind: 'HSN', title: 'Grease & Industrial Lubricants (AP3 / Chassis / Hub)', category: 'Oils', gstRate: 18, keywords: ['grease', 'ap3', 'hub grease', 'chassis grease', 'veedol grease', 'lubricant'] },
  { code: '38190010', kind: 'HSN', title: 'Hydraulic Brake Fluid (DOT 3 / DOT 4)', category: 'Fluids', gstRate: 18, keywords: ['brake oil', 'brake fluid', 'dot3', 'dot4', 'clutch oil', 'hydraulic fluid'] },
  { code: '38200000', kind: 'HSN', title: 'Anti-freeze & Radiator Coolant (TVS / Golden Cruiser)', category: 'Fluids', gstRate: 18, keywords: ['coolant', 'tvs coolant', 'radiator coolant', 'antifreeze', 'def', 'adblue'] },

  // Chapter 70 — Glass & Mirrors
  { code: '70072110', kind: 'HSN', title: 'Laminated Windshield / Front Glass', category: 'Glass', gstRate: 18, keywords: ['glass', 'windshield', 'front glass', 'door glass'] },
  { code: '70091090', kind: 'HSN', title: 'Rear-View & Side Mirrors (Side Mirror / Dadi)', category: 'Mirrors', gstRate: 18, keywords: ['mirror', 'side mirror', 'rear view', 'blind spot', 'looking glass', 'dadi', 'said dadi'] },
];

export type HsnSacFilter = 'ALL' | CodeKind;

export function searchHsnSuggestions(
  query: string,
  limit = 10,
  filter: HsnSacFilter = 'ALL'
): HsnSacSuggestion[] {
  const pool =
    filter === 'ALL'
      ? TRUCK_AUTO_HSN_SAC_CODES
      : TRUCK_AUTO_HSN_SAC_CODES.filter((item) => item.kind === filter);

  const q = query.trim().toLowerCase();
  if (!q) {
    return pool.slice(0, limit);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: HsnSacSuggestion; score: number }> = [];

  for (const item of pool) {
    const code = item.code.toLowerCase();
    const title = item.title.toLowerCase();
    const cat = item.category.toLowerCase();
    const kind = item.kind.toLowerCase();
    const kw = item.keywords.join(' ');
    let score = 0;

    if (code === q) score += 100;
    else if (code.startsWith(q)) score += 75;
    else if (code.includes(q)) score += 45;

    if (q === kind) score += 40;

    for (const tok of tokens) {
      if (tok.length < 2) continue;
      if (item.keywords.some((k) => k === tok)) score += 32;
      else if (kw.includes(tok)) score += 18;
      if (title.includes(tok)) score += 16;
      if (cat.includes(tok)) score += 12;
      if (code.includes(tok)) score += 15;
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.item.code.length - a.item.code.length)
    .slice(0, limit)
    .map((s) => s.item);
}
