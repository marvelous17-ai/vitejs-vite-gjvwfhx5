import React, { useEffect, useState } from 'react';
import TopBar from './components/TopBar';
import { exportCsv, parseCsv } from './utils/csv';
import { supabase, signInWithEmail } from './supabaseClient';

const STORAGE_KEY = 'biz_inv_proto_v1';

const DEFAULTS = {
  users: [
    {
      id: 1,
      name: 'Owner Olawale',
      email: 'owner@shop.com',
      roles: ['owner'],
      isActive: true,
    },
    {
      id: 2,
      name: 'Admin Ada',
      email: 'admin@shop.com',
      roles: ['admin'],
      isActive: true,
    },
    {
      id: 3,
      name: 'Manager Musa',
      email: 'manager@shop.com',
      roles: ['manager'],
      isActive: true,
    },
    {
      id: 4,
      name: 'Clerk Chi',
      email: 'clerk@shop.com',
      roles: ['clerk'],
      isActive: true,
    },
    {
      id: 5,
      name: 'Auditor Ayo',
      email: 'auditor@shop.com',
      roles: ['auditor'],
      isActive: true,
    },
  ],
  products: [
    { id: 1, sku: 'MILK-001', name: 'SuperMilk (1L)', unit: 'pcs' },
    { id: 2, sku: 'BREAD-01', name: 'Brown Bread', unit: 'pcs' },
  ],
  batches: [
    {
      id: 1,
      productId: 1,
      batchNo: 'BATCH-M1',
      qtyReceived: 100,
      qtyRemaining: 100,
      receivedDate: '2025-08-01',
      expiryDate: '2025-09-05',
      supplier: 'DairyLtd',
    },
    {
      id: 2,
      productId: 2,
      batchNo: 'BATCH-B1',
      qtyReceived: 50,
      qtyRemaining: 50,
      receivedDate: '2025-08-20',
      expiryDate: '2025-09-20',
      supplier: 'BakeryCo',
    },
  ],
  movements: [],
  corrections: [],
  audit: [],
  locations: [
    { id: 'store', name: 'Store Room' },
    { id: 'shelf', name: 'Shelf (Shop floor)' },
  ],
  settings: { lowStockThreshold: 10, nearExpiryDays: 30 },
};

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULTS;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return DEFAULTS;
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function nextId(items) {
  return items && items.length
    ? Math.max(...items.map((i) => i.id || 0)) + 1
    : 1;
}
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function App() {
  const [state, setState] = useState(loadState());
  const [currentUserId, setCurrentUserId] = useState(
    state.users[0]?.id || null
  );
  const [activeTab, setActiveTab] = useState('dashboard');

  useEffect(() => {
    saveState(state);
  }, [state]);

  function logAction(
    userId,
    action,
    targetTable = null,
    targetId = null,
    diff = null
  ) {
    const entry = {
      id: nextId(state.audit),
      userId,
      action,
      targetTable,
      targetId,
      diff,
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({ ...s, audit: [...s.audit, entry] }));
  }

  // simplified implementations (same as the single-file prototype)
  function inviteUser(invite) {
    const id = nextId(state.users);
    const user = { id, ...invite, isActive: true };
    setState((s) => ({ ...s, users: [...s.users, user] }));
    logAction(currentUserId, `invite_user:${invite.email}`, 'users', id);
  }
  function deactivateUser(userId, reason = 'deactivated', reassignTo = null) {
    setState((s) => ({
      ...s,
      users: s.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              isActive: false,
              deactivatedAt: new Date().toISOString(),
              deactivationReason: reason,
            }
          : u
      ),
    }));
    logAction(currentUserId, `deactivate_user:${userId}`, 'users', userId, {
      reason,
      reassignTo,
    });
  }
  function reactivateUser(userId) {
    setState((s) => ({
      ...s,
      users: s.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              isActive: true,
              deactivatedAt: null,
              deactivationReason: null,
            }
          : u
      ),
    }));
    logAction(currentUserId, `reactivate_user:${userId}`, 'users', userId);
  }

  function addProduct({ sku, name, unit }) {
    const id = nextId(state.products);
    const product = { id, sku, name, unit };
    setState((s) => ({ ...s, products: [...s.products, product] }));
    logAction(currentUserId, `add_product:${sku}`, 'products', id, { product });
  }

  function addBatch({
    productId,
    batchNo,
    qty,
    receivedDate,
    expiryDate,
    supplier,
  }) {
    const id = nextId(state.batches);
    const batch = {
      id,
      productId: Number(productId),
      batchNo,
      qtyReceived: Number(qty),
      qtyRemaining: Number(qty),
      receivedDate,
      expiryDate,
      supplier,
    };
    setState((s) => ({ ...s, batches: [...s.batches, batch] }));
    logAction(currentUserId, `add_batch:${batchNo}`, 'batches', id, { batch });
  }

  function createMovement({
    type,
    productId,
    qty,
    fromLocation,
    toLocation,
    batchId = null,
    reason = null,
    relatedMovementId = null,
    status = 'done',
  }) {
    const id = nextId(state.movements);
    const m = {
      id,
      type,
      productId: Number(productId),
      batchId: batchId ? Number(batchId) : null,
      qty: Number(qty),
      fromLocation,
      toLocation,
      createdBy: currentUserId,
      status,
      relatedMovementId,
      reason,
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({ ...s, movements: [...s.movements, m] }));
    logAction(currentUserId, `create_movement:${type}`, 'movements', id, { m });
    // IN / OUT batch adjustments simplified
    if (type === 'IN') {
      if (m.batchId)
        setState((s) => ({
          ...s,
          batches: s.batches.map((b) =>
            b.id === m.batchId
              ? {
                  ...b,
                  qtyReceived: b.qtyReceived + m.qty,
                  qtyRemaining: b.qtyRemaining + m.qty,
                }
              : b
          ),
        }));
      else {
        const newBatch = {
          id: nextId(state.batches),
          productId: m.productId,
          batchNo: `BATCH-${Date.now()}`,
          qtyReceived: m.qty,
          qtyRemaining: m.qty,
          receivedDate: todayISO(),
          expiryDate: '',
          supplier: 'Unknown',
        };
        setState((s) => ({ ...s, batches: [...s.batches, newBatch] }));
      }
    }
    if (type === 'OUT') {
      let remaining = m.qty;
      const updated = state.batches.map((b) => ({ ...b }));
      updated.sort(
        (a, b) => new Date(a.receivedDate) - new Date(b.receivedDate)
      );
      for (let b of updated) {
        if (remaining <= 0) break;
        if (b.productId !== m.productId) continue;
        if (!b.qtyRemaining || b.qtyRemaining <= 0) continue;
        const take = Math.min(b.qtyRemaining, remaining);
        b.qtyRemaining -= take;
        remaining -= take;
      }
      setState((s) => ({ ...s, batches: updated }));
    }
    return m;
  }

  function submitCorrection({ movementId, qty, reason }) {
    const id = nextId(state.corrections);
    const c = {
      id,
      movementId,
      qty: Number(qty),
      reason,
      requestedBy: currentUserId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({ ...s, corrections: [...s.corrections, c] }));
    logAction(
      currentUserId,
      `submit_correction:${movementId}`,
      'corrections',
      id,
      { c }
    );
  }
  function approveCorrection(correctionId) {
    const corr = state.corrections.find((c) => c.id === correctionId);
    if (!corr) return;
    createMovement({
      type: 'ADJUSTMENT',
      productId:
        state.movements.find((m) => m.id === corr.movementId)?.productId || 0,
      qty: corr.qty,
      fromLocation: null,
      toLocation: null,
      relatedMovementId: corr.movementId,
      reason: corr.reason,
    });
    setState((s) => ({
      ...s,
      corrections: s.corrections.map((c) =>
        c.id === correctionId
          ? {
              ...c,
              status: 'approved',
              approvedBy: currentUserId,
              approvedAt: new Date().toISOString(),
            }
          : c
      ),
    }));
    logAction(
      currentUserId,
      `approve_correction:${correctionId}`,
      'corrections',
      correctionId
    );
  }

  // queries
  function productBatches(productId) {
    return state.batches.filter((b) => b.productId === Number(productId));
  }
  function stockOnHand(productId) {
    const batches = productBatches(productId);
    return batches.reduce((sum, b) => sum + (b.qtyRemaining || 0), 0);
  }
  function nearExpiryBatches() {
    const days = state.settings.nearExpiryDays;
    const today = new Date();
    return state.batches
      .filter((b) => b.qtyRemaining > 0 && b.expiryDate)
      .map((b) => ({
        ...b,
        daysToExpiry: Math.ceil(
          (new Date(b.expiryDate) - today) / (1000 * 60 * 60 * 24)
        ),
      }))
      .filter((b) => b.daysToExpiry <= days)
      .sort((a, b) => a.daysToExpiry - b.daysToExpiry);
  }
  function lowStockProducts() {
    return state.products.filter(
      (p) => stockOnHand(p.id) <= state.settings.lowStockThreshold
    );
  }

  // CSV export example: export products and stock
  function handleExportStock() {
    const rows = state.products.map((p) => ({
      sku: p.sku,
      name: p.name,
      stock: stockOnHand(p.id),
    }));
    exportCsv(rows, ['sku', 'name', 'stock'], 'stock.csv');
  }

  // simple Supabase demo: request sign-in link
  async function supabaseSignIn(email) {
    if (!email) return alert('enter email');
    const { error } = await signInWithEmail(email);
    if (error) alert('Supabase sign-in error: ' + error.message);
    else alert('Check your email for a login link (Supabase OTP).');
  }

  return (
    <div className="app-root">
      <TopBar
        users={state.users}
        currentUserId={currentUserId}
        setCurrentUserId={setCurrentUserId}
      />
      <div className="nav">
        {[
          'dashboard',
          'products',
          'receive',
          'transfers',
          'users',
          'corrections',
          'audit',
        ].map((tab) => (
          <button
            key={tab}
            className={activeTab === tab ? 'nav-active' : ''}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="content">
        {activeTab === 'dashboard' && (
          <div>
            <h2>Dashboard</h2>
            <div className="cards">
              <div className="card">
                <h4>Total SKUs</h4>
                <div className="big">{state.products.length}</div>
              </div>
              <div className="card">
                <h4>Near expiry</h4>
                <div>{nearExpiryBatches().length} batches</div>
              </div>
              <div className="card">
                <h4>Low stock</h4>
                <div>{lowStockProducts().length} products</div>
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <button onClick={handleExportStock}>Export stock CSV</button>
            </div>
            <div style={{ marginTop: 12 }}>
              <h3>Supabase demo sign-in (optional)</h3>
              <input placeholder="email" id="supemail" />{' '}
              <button
                onClick={() =>
                  supabaseSignIn(document.getElementById('supemail').value)
                }
              >
                Send sign-in link
              </button>
            </div>
          </div>
        )}

        {activeTab === 'products' && (
          <div>
            <h2>Products</h2>
            <ProductEditor
              addProduct={addProduct}
              products={state.products}
              addBatch={addBatch}
              stockOnHand={stockOnHand}
            />
          </div>
        )}

        {activeTab === 'receive' && (
          <div>
            <h2>Receive</h2>
            <ReceiveForm
              products={state.products}
              addBatch={addBatch}
              createMovement={createMovement}
            />
          </div>
        )}

        {activeTab === 'transfers' && (
          <div>
            <h2>Transfers / OUT</h2>
            <TransferForm
              products={state.products}
              createMovement={createMovement}
              movements={state.movements}
              users={state.users}
            />
          </div>
        )}

        {activeTab === 'users' && (
          <div>
            <h2>Users</h2>
            <UsersView
              users={state.users}
              inviteUser={inviteUser}
              deactivateUser={deactivateUser}
              reactivateUser={reactivateUser}
            />
          </div>
        )}

        {activeTab === 'corrections' && (
          <div>
            <h2>Corrections</h2>
            <CorrectionsView
              movements={state.movements}
              corrections={state.corrections}
              submitCorrection={submitCorrection}
              approveCorrection={approveCorrection}
              users={state.users}
            />
          </div>
        )}

        {activeTab === 'audit' && (
          <div>
            <h2>Audit log</h2>
            <table className="full-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {state.audit
                  .slice()
                  .reverse()
                  .map((a) => (
                    <tr key={a.id}>
                      <td>{new Date(a.createdAt).toLocaleString()}</td>
                      <td>
                        {state.users.find((u) => u.id === a.userId)?.name}
                      </td>
                      <td>{a.action}</td>
                      <td>
                        {a.targetTable}:{a.targetId}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// Small local components used by App
function ProductEditor({ addProduct, products, addBatch, stockOnHand }) {
  const [form, setForm] = useState({ sku: '', name: '', unit: 'pcs' });
  return (
    <div className="grid">
      <div className="card">
        <h4>Add product</h4>
        <input
          placeholder="SKU"
          value={form.sku}
          onChange={(e) => setForm({ ...form, sku: e.target.value })}
        />
        <input
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <button
          onClick={() => {
            if (!form.sku || !form.name) return alert('fill');
            addProduct(form);
            setForm({ sku: '', name: '', unit: 'pcs' });
          }}
        >
          Add
        </button>
      </div>
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h4>Products list</h4>
        <table className="full-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Name</th>
              <th>Stock</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.sku}</td>
                <td>{p.name}</td>
                <td>{stockOnHand(p.id)}</td>
                <td>
                  <button
                    onClick={() => {
                      const batchNo = prompt('batch no');
                      const qty = prompt('qty');
                      if (batchNo && qty)
                        addBatch({
                          productId: p.id,
                          batchNo,
                          qty,
                          receivedDate: todayISO(),
                          expiryDate: prompt('expiry YYYY-MM-DD'),
                          supplier: prompt('supplier'),
                        });
                    }}
                  >
                    Add batch
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReceiveForm({ products, addBatch, createMovement }) {
  const [form, setForm] = useState({
    productId: products[0]?.id || '',
    batchNo: '',
    qty: 0,
    expiryDate: '',
    supplier: '',
  });
  return (
    <div className="grid">
      <div className="card">
        <select
          value={form.productId}
          onChange={(e) => setForm({ ...form, productId: e.target.value })}
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          placeholder="Batch No"
          value={form.batchNo}
          onChange={(e) => setForm({ ...form, batchNo: e.target.value })}
        />
        <input
          type="number"
          placeholder="Qty"
          value={form.qty}
          onChange={(e) => setForm({ ...form, qty: e.target.value })}
        />
        <input
          type="date"
          value={form.expiryDate}
          onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
        />
        <input
          placeholder="Supplier"
          value={form.supplier}
          onChange={(e) => setForm({ ...form, supplier: e.target.value })}
        />
        <button
          onClick={() => {
            if (!form.productId || !form.qty) return alert('fill');
            addBatch({
              productId: form.productId,
              batchNo: form.batchNo || `BATCH-${Date.now()}`,
              qty: form.qty,
              receivedDate: todayISO(),
              expiryDate: form.expiryDate,
              supplier: form.supplier,
            });
            createMovement({
              type: 'IN',
              productId: form.productId,
              qty: form.qty,
              toLocation: 'store',
            });
            setForm({
              productId: products[0]?.id || '',
              batchNo: '',
              qty: 0,
              expiryDate: '',
              supplier: '',
            });
          }}
        >
          Receive
        </button>
      </div>
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h4>Recent batches</h4>
        <table className="full-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Batch</th>
              <th>Remaining</th>
              <th>Expiry</th>
            </tr>
          </thead>
          <tbody>{/* rendering handled via main state in App */}</tbody>
        </table>
      </div>
    </div>
  );
}

function TransferForm({ products, createMovement, movements, users }) {
  const [form, setForm] = useState({
    productId: products[0]?.id || '',
    qty: 0,
  });
  return (
    <div className="grid">
      <div className="card">
        <select
          value={form.productId}
          onChange={(e) => setForm({ ...form, productId: e.target.value })}
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          placeholder="Qty"
          value={form.qty}
          onChange={(e) => setForm({ ...form, qty: e.target.value })}
        />
        <button
          onClick={() => {
            if (!form.productId || !form.qty) return alert('fill');
            createMovement({
              type: 'OUT',
              productId: form.productId,
              qty: form.qty,
              fromLocation: 'store',
              toLocation: 'shelf',
            });
            setForm({ productId: products[0]?.id || '', qty: 0 });
          }}
        >
          Move to shelf
        </button>
      </div>
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h4>Movements</h4>
        <table className="full-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Product</th>
              <th>Qty</th>
              <th>By</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {movements
              .slice()
              .reverse()
              .map((m) => (
                <tr key={m.id}>
                  <td>{m.type}</td>
                  <td>{products.find((p) => p.id === m.productId)?.name}</td>
                  <td>{m.qty}</td>
                  <td>{users.find((u) => u.id === m.createdBy)?.name}</td>
                  <td>{new Date(m.createdAt).toLocaleString()}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UsersView({ users, inviteUser, deactivateUser, reactivateUser }) {
  const [form, setForm] = useState({ name: '', email: '', roles: 'clerk' });
  return (
    <div className="grid">
      <div className="card">
        <h4>Invite user</h4>
        <input
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <input
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <select
          value={form.roles}
          onChange={(e) => setForm({ ...form, roles: e.target.value })}
        >
          <option value="clerk">clerk</option>
          <option value="manager">manager</option>
          <option value="auditor">auditor</option>
          <option value="admin">admin</option>
        </select>
        <button
          onClick={() => {
            if (!form.name || !form.email) return alert('fill');
            inviteUser({
              name: form.name,
              email: form.email,
              roles: [form.roles],
            });
            setForm({ name: '', email: '', roles: 'clerk' });
          }}
        >
          Invite
        </button>
      </div>
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h4>All users</h4>
        <table className="full-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Roles</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.roles.join(',')}</td>
                <td>{u.isActive ? 'active' : 'inactive'}</td>
                <td>
                  {u.isActive ? (
                    <button
                      onClick={() => {
                        const reason =
                          prompt('reason for deactivation') || 'resigned';
                        const reassign = prompt(
                          'reassign to user id (optional)'
                        );
                        deactivateUser(
                          u.id,
                          reason,
                          reassign ? Number(reassign) : null
                        );
                      }}
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button onClick={() => reactivateUser(u.id)}>
                      Reactivate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CorrectionsView({
  movements,
  corrections,
  submitCorrection,
  approveCorrection,
  users,
}) {
  const [form, setForm] = useState({ movementId: '', qty: 0, reason: '' });
  return (
    <div className="grid">
      <div className="card">
        <h4>Submit correction</h4>
        <select
          value={form.movementId}
          onChange={(e) => setForm({ ...form, movementId: e.target.value })}
        >
          <option value="">select movement</option>
          {movements.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id} - {m.type} - {m.productId} - {m.qty}
            </option>
          ))}
        </select>
        <input
          type="number"
          placeholder="correction qty (+/-)"
          value={form.qty}
          onChange={(e) => setForm({ ...form, qty: e.target.value })}
        />
        <input
          placeholder="reason"
          value={form.reason}
          onChange={(e) => setForm({ ...form, reason: e.target.value })}
        />
        <button
          onClick={() => {
            if (!form.movementId || !form.qty) return alert('fill');
            submitCorrection({
              movementId: Number(form.movementId),
              qty: form.qty,
              reason: form.reason,
            });
            setForm({ movementId: '', qty: 0, reason: '' });
          }}
        >
          Submit
        </button>
      </div>
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <h4>Pending corrections</h4>
        <table className="full-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Movement</th>
              <th>Qty</th>
              <th>Reason</th>
              <th>By</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {corrections.map((c) => (
              <tr key={c.id}>
                <td>{c.id}</td>
                <td>{c.movementId}</td>
                <td>{c.qty}</td>
                <td>{c.reason}</td>
                <td>{users.find((u) => u.id === c.requestedBy)?.name}</td>
                <td>{c.status}</td>
                <td>
                  {c.status === 'pending' ? (
                    <button onClick={() => approveCorrection(c.id)}>
                      Approve
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
