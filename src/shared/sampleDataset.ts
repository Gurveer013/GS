import type {
  ActionItem,
  BusinessDataset,
  LedgerTransaction,
  MarketingCampaign,
  ProductRecord,
} from './types.ts';

function makeDate(year: number, month: number, day: number): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function createSampleDataset(businessId: string, businessName = 'UrbanCart Retail Mart'): BusinessDataset {
  const now = new Date().toISOString();

  const products: ProductRecord[] = [
    {
      id: `${businessId}-prod-1`,
      businessId,
      name: 'Artisan Arabica Coffee Beans 500g',
      sku: 'UC-COF-500',
      category: 'Beverages',
      sellingPrice: 680,
      purchaseCost: 390,
      stockQty: 18,
      reorderLevel: 30,
      updatedAt: now,
    },
    {
      id: `${businessId}-prod-2`,
      businessId,
      name: 'Cold-Pressed Extra Virgin Olive Oil 1L',
      sku: 'UC-OIL-1000',
      category: 'Pantry',
      sellingPrice: 1150,
      purchaseCost: 780,
      stockQty: 42,
      reorderLevel: 20,
      updatedAt: now,
    },
    {
      id: `${businessId}-prod-3`,
      businessId,
      name: 'Smart Stainless Steel Thermos 750ml',
      sku: 'UC-THM-750',
      category: 'Homeware',
      sellingPrice: 920,
      purchaseCost: 540,
      stockQty: 64,
      reorderLevel: 25,
      updatedAt: now,
    },
    {
      id: `${businessId}-prod-4`,
      businessId,
      name: 'Organic Millet Breakfast Granola 400g',
      sku: 'UC-GRN-400',
      category: 'Snacks',
      sellingPrice: 340,
      purchaseCost: 275,
      stockQty: 95,
      reorderLevel: 25,
      updatedAt: now,
    },
    {
      id: `${businessId}-prod-5`,
      businessId,
      name: 'Ceramic Pour-Over Dripper Set',
      sku: 'UC-CER-01',
      category: 'Homeware',
      sellingPrice: 1450,
      purchaseCost: 820,
      stockQty: 148,
      reorderLevel: 15,
      updatedAt: now,
    },
    {
      id: `${businessId}-prod-6`,
      businessId,
      name: 'Himalayan Wildflower Raw Honey 350g',
      sku: 'UC-HNY-350',
      category: 'Pantry',
      sellingPrice: 490,
      purchaseCost: 270,
      stockQty: 26,
      reorderLevel: 20,
      updatedAt: now,
    },
  ];

  const customers = [
    { id: 'cust-01', name: 'Aarav Mehta' },
    { id: 'cust-02', name: 'Priya Nair' },
    { id: 'cust-03', name: 'Rohan Kulkarni' },
    { id: 'cust-04', name: 'Sneha Deshmukh' },
    { id: 'cust-05', name: 'Vikram Joshi' },
    { id: 'cust-06', name: 'Ananya Sharma' },
    { id: 'cust-07', name: 'Kabir Verma' },
    { id: 'cust-08', name: 'Meera Iyer' },
    { id: 'cust-09', name: 'Dev Patel' },
    { id: 'cust-10', name: 'Neha Kapoor' },
    { id: 'cust-11', name: 'Siddharth Rao' },
    { id: 'cust-12', name: 'Kavita Gupta' },
  ];

  // Generate 14 consecutive months up to Nov 2026
  const months: Array<{ year: number; month: number; factor: number; expBump: number }> = [
    { year: 2025, month: 10, factor: 0.86, expBump: 0 },
    { year: 2025, month: 11, factor: 0.94, expBump: 0 },
    { year: 2025, month: 12, factor: 1.12, expBump: 4500 },
    { year: 2026, month: 1, factor: 0.91, expBump: 0 },
    { year: 2026, month: 2, factor: 0.95, expBump: 0 },
    { year: 2026, month: 3, factor: 1.02, expBump: 1200 },
    { year: 2026, month: 4, factor: 1.04, expBump: 1500 },
    { year: 2026, month: 5, factor: 1.08, expBump: 2400 },
    { year: 2026, month: 6, factor: 1.05, expBump: 3200 },
    { year: 2026, month: 7, factor: 1.11, expBump: 5800 },
    { year: 2026, month: 8, factor: 1.16, expBump: 9500 },
    { year: 2026, month: 9, factor: 1.21, expBump: 14500 },
    { year: 2026, month: 10, factor: 1.28, expBump: 22000 },
    { year: 2026, month: 11, factor: 1.34, expBump: 31500 },
  ];

  const baseQuantities = [36, 28, 22, 48, 8, 25];
  const gstRates = [12, 5, 18, 5, 18, 5];

  const transactions: LedgerTransaction[] = [];
  let txSeq = 1;

  months.forEach((m, mIdx) => {
    products.forEach((p, pIdx) => {
      // Simulate realistic divergence: Granola (pIdx 3) grows revenue but low margin;
      // Ceramic Dripper (pIdx 4) slows down in recent months; Coffee (pIdx 0) surges.
      let productTrend = 1;
      if (pIdx === 0) productTrend = 1 + mIdx * 0.035;
      if (pIdx === 3) productTrend = 1 + mIdx * 0.04;
      if (pIdx === 4) productTrend = Math.max(0.45, 1.2 - mIdx * 0.05);

      const totalQty = Math.max(3, Math.round(baseQuantities[pIdx] * m.factor * productTrend));
      // Split into 2 realistic sales entries per product per month
      const qtyA = Math.ceil(totalQty * 0.55);
      const qtyB = totalQty - qtyA;
      const custA = customers[(mIdx + pIdx) % customers.length];
      const custB = customers[(mIdx * 2 + pIdx + 3) % customers.length];

      const price = p.sellingPrice ?? 0;
      const cost = p.purchaseCost ?? 0;
      const discountA = pIdx === 3 && mIdx >= 9 ? Math.round(qtyA * price * 0.08) : 0;

      transactions.push({
        id: `${businessId}-tx-${txSeq++}`,
        businessId,
        date: makeDate(m.year, m.month, 6 + pIdx * 2),
        type: 'sale',
        category: p.category || 'Retail Sale',
        description: `Order batch #${mIdx + 1}-${pIdx + 1}A`,
        productId: p.id,
        productName: p.name,
        quantity: qtyA,
        unitPrice: price,
        unitCost: cost,
        amount: qtyA * price - discountA,
        discountAmount: discountA,
        gstRate: gstRates[pIdx],
        isTaxable: true,
        customerId: custA.id,
        customerName: custA.name,
        orderId: `ORD-${m.year}${String(m.month).padStart(2, '0')}-${pIdx}1`,
        source: 'sample',
      });

      if (qtyB > 0) {
        transactions.push({
          id: `${businessId}-tx-${txSeq++}`,
          businessId,
          date: makeDate(m.year, m.month, 17 + pIdx * 2),
          type: 'sale',
          category: p.category || 'Retail Sale',
          description: `Order batch #${mIdx + 1}-${pIdx + 1}B`,
          productId: p.id,
          productName: p.name,
          quantity: qtyB,
          unitPrice: price,
          unitCost: cost,
          amount: qtyB * price,
          discountAmount: 0,
          gstRate: gstRates[pIdx],
          isTaxable: true,
          customerId: custB.id,
          customerName: custB.name,
          orderId: `ORD-${m.year}${String(m.month).padStart(2, '0')}-${pIdx}2`,
          source: 'sample',
        });
      }
    });

    // Operating expenses (Rent, Payroll, Utilities, Logistics & Packaging)
    const rent = 32000;
    const payroll = 42000 + (mIdx >= 8 ? 6000 : 0);
    const utilities = 6800 + (mIdx % 3) * 650;
    // Logistics & Packaging spikes sharply in recent months, creating clear profit leakage!
    const logistics = 11500 + m.expBump;
    const inventoryRestock = Math.round(
      products.reduce((acc, p, idx) => acc + (p.purchaseCost ?? 0) * Math.round(baseQuantities[idx] * m.factor * 0.45), 0)
    );

    const expensesList = [
      { category: 'Store Rent', desc: 'Monthly retail store lease', amount: rent, gstRate: 18, taxable: true },
      { category: 'Staff Payroll', desc: 'Store staff salaries & shifts', amount: payroll, gstRate: 0, taxable: false },
      { category: 'Utilities & POS', desc: 'Electricity, internet & billing software', amount: utilities, gstRate: 18, taxable: true },
      { category: 'Logistics & Packaging', desc: 'Last-mile shipping, fuel & cartons', amount: logistics, gstRate: 18, taxable: true },
      { category: 'Inventory Procurement', desc: 'Wholesale supplier stock purchases', amount: inventoryRestock, gstRate: 12, taxable: true },
    ];

    expensesList.forEach((exp, eIdx) => {
      transactions.push({
        id: `${businessId}-tx-${txSeq++}`,
        businessId,
        date: makeDate(m.year, m.month, 25 + (eIdx % 4)),
        type: 'expense',
        category: exp.category,
        description: exp.desc,
        amount: exp.amount,
        gstRate: exp.gstRate,
        isTaxable: exp.taxable,
        source: 'sample',
      });
    });
  });

  const campaigns: MarketingCampaign[] = [
    {
      id: `${businessId}-camp-1`,
      businessId,
      name: 'Morning Brew Instagram Reels',
      channel: 'Instagram Ads',
      startDate: '2026-08-01',
      endDate: '2026-09-15',
      budget: 24000,
      expenditure: 22500,
      leadsGenerated: 410,
      newCustomers: 78,
      ordersGenerated: 112,
      attributedRevenue: 84600,
      notes: 'Focused on Arabica Coffee & Honey bundles.',
      createdAt: now,
    },
    {
      id: `${businessId}-camp-2`,
      businessId,
      name: 'Festive Pantry Search Campaign',
      channel: 'Google Search',
      startDate: '2026-10-01',
      endDate: '2026-11-15',
      budget: 35000,
      expenditure: 34200,
      leadsGenerated: 520,
      newCustomers: 94,
      ordersGenerated: 145,
      attributedRevenue: 118500,
      notes: 'High-intent local search terms.',
      createdAt: now,
    },
    {
      id: `${businessId}-camp-3`,
      businessId,
      name: 'Neighborhood Flyer & Print Drop',
      channel: 'Local Print',
      startDate: '2026-09-10',
      endDate: '2026-10-10',
      budget: 18000,
      expenditure: 17500,
      leadsGenerated: null,
      newCustomers: null,
      ordersGenerated: null,
      attributedRevenue: null,
      notes: 'No coupon code tracked — attribution unavailable.',
      createdAt: now,
    },
    {
      id: `${businessId}-camp-4`,
      businessId,
      name: 'Homeware Clearance Email Blast',
      channel: 'Email & WhatsApp',
      startDate: '2026-11-01',
      endDate: '2026-11-25',
      budget: 8000,
      expenditure: 6200,
      leadsGenerated: 180,
      newCustomers: 22,
      ordersGenerated: 48,
      attributedRevenue: 31400,
      notes: 'Targeted existing repeat buyers.',
      createdAt: now,
    },
  ];

  const actions: ActionItem[] = [
    {
      id: `${businessId}-act-1`,
      businessId,
      insightKey: 'logistics-leakage',
      title: 'Renegotiate last-mile delivery & consolidate packaging',
      problem: 'Logistics & Packaging expenses increased sharply over recent months, compressing net profit margin.',
      evidence: 'Logistics & Packaging rose from ₹11,500/mo baseline to ₹43,000 in Nov 2026 (+274%).',
      possibleCause: 'Split shipments and rising courier surcharges on low-ticket orders.',
      financialImpact: 'Estimated ₹15,000–₹22,000/month excess cost leakage if unaddressed.',
      solution: 'Introduce a free-shipping order threshold and batch supplier pickups weekly.',
      priorityScore: 91,
      priority: 'Critical',
      difficulty: 'Medium',
      estimatedImprovement: 'Potential 4%–6% net margin recovery (hypothetical estimate)',
      timeframe: '14–30 days',
      successMeasurement: 'Monthly Logistics ratio falls below 8% of revenue.',
      status: 'in_progress',
      notes: 'Comparing 2 local courier aggregators this week.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${businessId}-act-2`,
      businessId,
      insightKey: 'coffee-reorder',
      title: 'Expedite restock for Artisan Arabica Coffee Beans 500g',
      problem: 'Top revenue contributor is below its configured reorder threshold.',
      evidence: 'Available stock is 18 units vs reorder level of 30 units while monthly demand exceeds 50 units.',
      possibleCause: 'Accelerated repeat demand outpacing fixed monthly reorder cadence.',
      financialImpact: 'Risk of ₹35,000+ lost monthly sales if stockout occurs.',
      solution: 'Place immediate replenishment PO for 65 units and raise safety buffer to 35 units.',
      priorityScore: 88,
      priority: 'High',
      difficulty: 'Low',
      estimatedImprovement: 'Prevents revenue interruption on highest-ranked SKU',
      timeframe: '3–7 days',
      successMeasurement: 'Zero stockout days in next 30-day cycle.',
      status: 'pending',
      notes: '',
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    business: {
      id: businessId,
      name: businessName,
      category: 'Specialty Grocery & Home Retail',
      currency: 'INR',
      isDemo: true,
      createdAt: now,
    },
    products,
    transactions,
    campaigns,
    actions,
    gstConfig: {
      businessId,
      registrationStatus: 'regular',
      defaultRate: 12,
      supplyType: 'intra_state',
      gstinNote: 'Sample retail GST profile for demonstration only',
      taxablePurchaseOverride: null,
    },
    uploadBatches: [
      {
        id: `${businessId}-batch-sample`,
        businessId,
        filename: 'urbancart_14m_sample_retail.csv',
        fileType: 'Built-in Sample Dataset',
        uploadedAt: now,
        rawRowCount: transactions.length,
        cleanRowCount: transactions.length,
        duplicateCount: 0,
        missingValueCount: 0,
        unusualValueCount: 0,
        dataQualityScore: 98,
        columnMappings: {
          date: 'date',
          type: 'type',
          productName: 'productName',
          quantity: 'quantity',
          unitPrice: 'unitPrice',
          unitCost: 'unitCost',
          amount: 'amount',
          category: 'category',
        },
        warnings: ['Sample/Demo dataset loaded for evaluation. Replace or append with your actual business records anytime.'],
        rawPreview: transactions.slice(0, 6).map((t) => ({
          date: t.date,
          type: t.type,
          product: t.productName ?? '-',
          category: t.category,
          quantity: t.quantity ?? '-',
          unitPrice: t.unitPrice ?? '-',
          amount: t.amount,
        })),
      },
    ],
  };
}

export function createEmptyDataset(
  businessId: string,
  businessName: string,
  category: string
): BusinessDataset {
  return {
    business: {
      id: businessId,
      name: businessName,
      category,
      currency: 'INR',
      isDemo: false,
      createdAt: new Date().toISOString(),
    },
    products: [],
    transactions: [],
    campaigns: [],
    actions: [],
    gstConfig: {
      businessId,
      registrationStatus: 'regular',
      defaultRate: 18,
      supplyType: 'intra_state',
      gstinNote: '',
      taxablePurchaseOverride: null,
    },
    uploadBatches: [],
  };
}
