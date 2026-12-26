import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import { normalizeReg, REG_REGEX, sanitizeText, sha256File, validateUploadFile } from './lib/security';
import { enqueueOp, flushQueue, readLastSyncTime, readQueue } from './lib/syncQueue';
import {
  CaseRecord,
  DocRecord,
  FinanceTx,
  MinistryProfile,
  NotificationItem,
  ParliamentMotion,
  SessionRole,
  TransferRecord,
  WorkflowStage
} from './types/portal';
import { OfficialA4Sheet } from './components/OfficialA4Sheet';
import { VerifyDocPage } from './components/VerifyDocPage';

const STAGES: WorkflowStage[] = [
  'Draft',
  'Submitted',
  'Received',
  'In Progress',
  'Under Review',
  'Approved',
  'Rejected',
  'Completed'
];

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const verifyParam = params.get('verify');

  const [sessionRole, setSessionRole] = useState<SessionRole | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<string>('executive');

  const [ministries, setMinistries] = useState<MinistryProfile[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [docs, setDocs] = useState<DocRecord[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [finance, setFinance] = useState<FinanceTx[]>([]);
  const [motions, setMotions] = useState<ParliamentMotion[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(readQueue().length);
  const [lastSync, setLastSync] = useState<string | null>(readLastSyncTime());

  // Selected form case (fixes "first case" bug)
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [routeToPresident, setRouteToPresident] = useState<boolean>(false);
  const [presidentSigned, setPresidentSigned] = useState<boolean>(false);

  // Student self-service inputs
  const [stuCategory, setStuCategory] = useState('Academic');
  const [stuTitle, setStuTitle] = useState('');
  const [stuDesc, setStuDesc] = useState('');
  const [stuFeedback, setStuFeedback] = useState('');

  // Finance inputs
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [txCat, setTxCat] = useState('Operations');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');

  // Parliament inputs
  const [motionTitle, setMotionTitle] = useState('');
  const [motionSummary, setMotionSummary] = useState('');

  // Cabinet search/folder
  const [docQuery, setDocQuery] = useState('');
  const [docFolder, setDocFolder] = useState('ALL');

  const idleTimerRef = useRef<number | null>(null);

  const resetIdleTimer = () => {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (!sessionRole) return;
    idleTimerRef.current = window.setTimeout(() => {
      void handleLogout();
    }, 300_000);
  };

  useEffect(() => {
    const events = ['click', 'keydown', 'mousemove', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer, { passive: true }));
    resetIdleTimer();
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [sessionRole]);

  async function loadScopedData(role: SessionRole) {
    const [mRes, cRes, dRes, tRes, fRes, moRes, nRes] = await Promise.all([
      supabase.from('ministries').select('*').order('code'),
      supabase.from('cases').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('docs').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('transfers').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('finance_transactions').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('parliament_motions').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)
    ]);

    if (mRes.data) setMinistries(mRes.data as MinistryProfile[]);
    if (cRes.data) setCases(cRes.data as CaseRecord[]);
    if (dRes.data) setDocs(dRes.data as DocRecord[]);
    if (tRes.data) setTransfers(tRes.data as TransferRecord[]);
    if (fRes.data) setFinance(fRes.data as FinanceTx[]);
    if (moRes.data) setMotions(moRes.data as ParliamentMotion[]);
    if (nRes.data) setNotifications(nRes.data as NotificationItem[]);

    const qRes = await flushQueue();
    setPendingCount(qRes.remaining);
    setLastSync(readLastSyncTime());
  }

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user?.id;
      if (!uid) return;
      const { data: roleRow } = await supabase
        .from('user_roles')
        .select('auth_user_id,role_code,ministry_code,student_reg,must_change_password')
        .eq('auth_user_id', uid)
        .maybeSingle();

      if (!roleRow) {
        await supabase.auth.signOut();
        setAuthError('Akaunti haijaunganishwa na role yoyote kwenye database.');
        return;
      }
      const typedRole = roleRow as SessionRole;
      setSessionRole(typedRole);
      setTab(typedRole.role_code === 'student' ? 'student' : 'executive');
      await loadScopedData(typedRole);

      channel = supabase
        .channel('mccohasso-prod-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cases' }, () => void loadScopedData(typedRole))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'transfers' }, () => void loadScopedData(typedRole))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => void loadScopedData(typedRole))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_transactions' }, () => void loadScopedData(typedRole))
        .subscribe();
    })();

    return () => {
      if (channel) void supabase.removeChannel(channel);
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !data.user) {
      setAuthError(error?.message || 'Imeshindikana kuingia.');
      return;
    }

    const { data: roleRow } = await supabase
      .from('user_roles')
      .select('auth_user_id,role_code,ministry_code,student_reg,must_change_password')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    if (!roleRow) {
      await supabase.auth.signOut();
      setAuthError('Akaunti yako haijaunganishwa na wizara/mwanafunzi kwenye database. Login imekataliwa.');
      return;
    }

    const typedRole = roleRow as SessionRole;
    setSessionRole(typedRole);
    setTab(typedRole.role_code === 'student' ? 'student' : 'executive');
    await loadScopedData(typedRole);
  }

  async function handleLogout() {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    await supabase.auth.signOut();
    setSessionRole(null);
    setCases([]);
    setDocs([]);
    setTransfers([]);
  }

  async function submitStudentCase(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionRole) return;
    const reg = normalizeReg(sessionRole.student_reg || 'NS4766/0000/2026');
    if (!REG_REGEX.test(reg)) return;

    const id = 'STU-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
    const payload = {
      id,
      ministry: stuCategory === 'Health' ? 'health' : stuCategory === 'Academic' ? 'education' : 'social',
      reg,
      student_name: email,
      category: sanitizeText(stuCategory),
      title: sanitizeText(stuTitle),
      description: sanitizeText(stuDesc),
      is_conf: stuCategory === 'Health',
      workflow_stage: 'Submitted' as WorkflowStage,
      student_response: '',
      student_feedback: '',
      doc_path: '',
      doc_hash: '',
      created_label: new Date().toLocaleString()
    };

    const { error } = await supabase.from('cases').insert(payload);
    if (error) {
      const q = enqueueOp({ table: 'cases', op: 'insert', payload });
      setPendingCount(q.length);
    } else {
      await loadScopedData(sessionRole);
    }
    setStuTitle('');
    setStuDesc('');
  }

  async function updateCaseStage(caseId: string, stage: WorkflowStage) {
    if (!sessionRole) return;
    const { error } = await supabase.from('cases').update({ workflow_stage: stage }).eq('id', caseId);
    if (error) {
      const q = enqueueOp({ table: 'cases', op: 'update', payload: { workflow_stage: stage }, matchCol: 'id', matchVal: caseId });
      setPendingCount(q.length);
    } else {
      await loadScopedData(sessionRole);
    }
  }

  async function submitStudentFeedback(caseId: string) {
    if (!sessionRole || !stuFeedback.trim()) return;
    const clean = sanitizeText(stuFeedback);
    await supabase.from('cases').update({ student_feedback: clean }).eq('id', caseId);
    setStuFeedback('');
    await loadScopedData(sessionRole);
  }

  async function uploadPrivateDoc(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !sessionRole) return;
    const check = validateUploadFile(file);
    if (!check.ok) {
      alert(check.error);
      return;
    }
    const hash = await sha256File(file);
    const ref = 'DOC-' + Date.now().toString(36).toUpperCase();
    const path = `ministries/${sessionRole.role_code}/${ref}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const { error: upErr } = await supabase.storage.from('mccohasso-private').upload(path, file, { upsert: false });
    if (upErr) {
      alert('Upload error: ' + upErr.message);
      return;
    }

    await supabase.from('docs').insert({
      ref,
      owner: sessionRole.role_code,
      folder: docFolder === 'ALL' ? 'General' : docFolder,
      category: 'Official',
      title: file.name,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      file_size: file.size,
      version: 1,
      approval_status: 'Pending',
      sha256_hash: hash,
      created_label: new Date().toLocaleString()
    });
    await loadScopedData(sessionRole);
  }

  async function openSignedDoc(storagePath: string) {
    const { data, error } = await supabase.storage.from('mccohasso-private').createSignedUrl(storagePath, 120);
    if (error || !data?.signedUrl) {
      alert('Imeshindikana kutengeneza signed URL.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function addFinanceTx(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionRole) return;
    const amount = Number(txAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    await supabase.from('finance_transactions').insert({
      tx_type: txType,
      category: sanitizeText(txCat),
      amount,
      description: sanitizeText(txDesc),
      approval_status: sessionRole.role_code === 'president' ? 'Approved' : 'Pending'
    });
    setTxAmount('');
    setTxDesc('');
    await loadScopedData(sessionRole);
  }

  async function createMotion(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionRole || !motionTitle.trim()) return;
    await supabase.from('parliament_motions').insert({
      title: sanitizeText(motionTitle),
      summary: sanitizeText(motionSummary)
    });
    setMotionTitle('');
    setMotionSummary('');
    await loadScopedData(sessionRole);
  }

  async function voteMotion(id: string, field: 'votes_yes' | 'votes_no' | 'votes_abstain') {
    if (!sessionRole) return;
    const current = motions.find((m) => m.id === id);
    if (!current) return;
    await supabase.from('parliament_motions').update({ [field]: current[field] + 1 }).eq('id', id);
    await loadScopedData(sessionRole);
  }

  if (verifyParam) {
    return (
      <>
        <div className="tz-strip" />
        <VerifyDocPage docRef={verifyParam} onClose={() => { window.location.href = '/'; }} />
      </>
    );
  }

  if (!sessionRole) {
    return (
      <>
        <div className="tz-strip" />
        <div className="shell" style={{ maxWidth: 460, marginTop: 48 }}>
          <div className="card">
            <h2 style={{ color: 'var(--green-dark)', marginBottom: 6 }}>MCCOHASSO Secure Portal</h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--muted)', marginBottom: 14 }}>
              Supabase Auth pekee — hakuna local fallback wala bypass.
            </p>
            {authError && <div className="badge red" style={{ marginBottom: 12 }}>{authError}</div>}
            <form onSubmit={handleLogin}>
              <label style={{ display: 'block', fontWeight: 700, marginBottom: 4 }}>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ marginBottom: 10 }} />
              <label style={{ display: 'block', fontWeight: 700, marginBottom: 4 }}>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ marginBottom: 14 }} />
              <button className="btn btn-primary" type="submit" style={{ width: '100%' }}>Ingia</button>
            </form>
          </div>
        </div>
        <footer className="foot">© 2026 MCCOHASSO • React + TypeScript + Supabase Production</footer>
      </>
    );
  }

  const isStudent = sessionRole.role_code === 'student';
  const isPresident = sessionRole.role_code === 'president';
  const activeMinistry = ministries.find((m) => m.code === sessionRole.role_code) || {
    code: sessionRole.role_code,
    name_sw: sessionRole.role_code.toUpperCase(),
    name_en: sessionRole.role_code.toUpperCase(),
    officer: email,
    phone: '',
    reg: '',
    dp_path: '',
    sig_path: '',
    auth_user_id: sessionRole.auth_user_id
  };
  const presidentProfile = ministries.find((m) => m.code === 'president');

  const incomeTotal = finance.filter((f) => f.tx_type === 'income' && f.approval_status === 'Approved').reduce((a, b) => a + Number(b.amount), 0);
  const expenseTotal = finance.filter((f) => f.tx_type === 'expense' && f.approval_status === 'Approved').reduce((a, b) => a + Number(b.amount), 0);
  const overdueTransfers = transfers.filter((t) => t.due_date && !t.ack_at && new Date(t.due_date) < new Date()).length;

  const selectedCase = cases.find((c) => c.id === selectedCaseId) || cases[0];
  const filteredDocs = docs.filter((d) => {
    const matchFolder = docFolder === 'ALL' || d.folder === docFolder;
    const matchQuery = !docQuery.trim() || d.title.toLowerCase().includes(docQuery.toLowerCase()) || d.ref.toLowerCase().includes(docQuery.toLowerCase());
    return matchFolder && matchQuery;
  });

  return (
    <>
      <div className="tz-strip" />
      <header className="topbar">
        <div className="topbar-inner">
          <div>
            <strong>MCCOHASSO</strong> • <span className="badge">{sessionRole.role_code.toUpperCase()}</span>
            {pendingCount > 0 && <span className="badge gold" style={{ marginLeft: 6 }}>Queue: {pendingCount}</span>}
            {lastSync && <span style={{ fontSize: '0.76rem', color: 'var(--muted)', marginLeft: 8 }}>Sync: {lastSync}</span>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={() => void loadScopedData(sessionRole)}>Sync</button>
            <button className="btn btn-danger" onClick={() => void handleLogout()}>Logout</button>
          </div>
        </div>
      </header>

      <div className="shell">
        <div className="tabs">
          {!isStudent && <button className={`tab-btn ${tab === 'executive' ? 'active' : ''}`} onClick={() => setTab('executive')}>Executive</button>}
          {!isStudent && <button className={`tab-btn ${tab === 'workflow' ? 'active' : ''}`} onClick={() => setTab('workflow')}>Workflow & Cases</button>}
          {!isStudent && <button className={`tab-btn ${tab === 'cabinet' ? 'active' : ''}`} onClick={() => setTab('cabinet')}>Cabinet</button>}
          {!isStudent && <button className={`tab-btn ${tab === 'form' ? 'active' : ''}`} onClick={() => setTab('form')}>Official A4 & QR</button>}
          <button className={`tab-btn ${tab === 'student' ? 'active' : ''}`} onClick={() => setTab('student')}>Student Portal</button>
          <button className={`tab-btn ${tab === 'parliament' ? 'active' : ''}`} onClick={() => setTab('parliament')}>Parliament</button>
          <button className={`tab-btn ${tab === 'finance' ? 'active' : ''}`} onClick={() => setTab('finance')}>Finance</button>
          <button className={`tab-btn ${tab === 'notifications' ? 'active' : ''}`} onClick={() => setTab('notifications')}>Notifications ({notifications.length})</button>
        </div>

        {tab === 'executive' && !isStudent && (
          <div>
            <div className="grid-4" style={{ marginBottom: 14 }}>
              <div className="stat"><div>Wizara</div><div className="stat-num">{ministries.length}</div></div>
              <div className="stat"><div>Kesi / Maombi</div><div className="stat-num">{cases.length}</div></div>
              <div className="stat red"><div>Kazi Zilizochelewa</div><div className="stat-num">{overdueTransfers}</div></div>
              <div className="stat"><div>Salio la Fedha (TZS)</div><div className="stat-num">{(incomeTotal - expenseTotal).toLocaleString()}</div></div>
            </div>
            <div className="card">
              <h3 style={{ color: 'var(--green-dark)', marginBottom: 8 }}>Performance ya Wizara</h3>
              <table>
                <thead><tr><th>Wizara</th><th>Kiongozi</th><th>Kesi</th></tr></thead>
                <tbody>
                  {ministries.map((m) => (
                    <tr key={m.code}>
                      <td>{m.name_sw}</td>
                      <td>{m.officer}</td>
                      <td>{cases.filter((c) => c.ministry === m.code).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'workflow' && !isStudent && (
          <div className="card">
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>Advanced Ministry Workflow</h3>
            <table>
              <thead><tr><th>Ref</th><th>Mwanafunzi</th><th>Kichwa</th><th>Hatua</th><th>Badili Hatua</th></tr></thead>
              <tbody>
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.id}</strong></td>
                    <td>{c.reg}</td>
                    <td>{c.title}</td>
                    <td><span className="badge">{c.workflow_stage}</span></td>
                    <td>
                      <select value={c.workflow_stage} onChange={(e) => void updateCaseStage(c.id, e.target.value as WorkflowStage)}>
                        {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'cabinet' && !isStudent && (
          <div className="card">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <input placeholder="Tafuta nyaraka..." value={docQuery} onChange={(e) => setDocQuery(e.target.value)} style={{ maxWidth: 260 }} />
              <select value={docFolder} onChange={(e) => setDocFolder(e.target.value)} style={{ maxWidth: 180 }}>
                <option value="ALL">Folders: ALL</option>
                <option value="General">General</option>
                <option value="Minutes">Minutes</option>
                <option value="Finance">Finance</option>
              </select>
              <label className="btn btn-primary">
                Upload Private File (PDF ≤10MB, Img ≤5MB)
                <input type="file" hidden onChange={(e) => void uploadPrivateDoc(e)} />
              </label>
            </div>
            <table>
              <thead><tr><th>Ref</th><th>Jina</th><th>Folder</th><th>Version</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {filteredDocs.map((d) => (
                  <tr key={d.ref}>
                    <td>{d.ref}</td>
                    <td>{d.title}</td>
                    <td>{d.folder}</td>
                    <td>v{d.version}</td>
                    <td><span className="badge">{d.approval_status}</span></td>
                    <td><button className="btn btn-outline" onClick={() => void openSignedDoc(d.storage_path)}>Signed URL</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'form' && !isStudent && (
          <div>
            <div className="card no-print" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <select value={selectedCase?.id || ''} onChange={(e) => setSelectedCaseId(e.target.value)} style={{ maxWidth: 320 }}>
                {cases.map((c) => <option key={c.id} value={c.id}>{c.id} — {c.title}</option>)}
              </select>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={routeToPresident} onChange={(e) => setRouteToPresident(e.target.checked)} style={{ width: 'auto' }} />
                Route to President
              </label>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={presidentSigned} onChange={(e) => setPresidentSigned(e.target.checked)} style={{ width: 'auto' }} />
                President Signed
              </label>
              <button className="btn btn-primary" onClick={() => window.print()}>Print A4</button>
            </div>
            {selectedCase && (
              <OfficialA4Sheet
                record={selectedCase}
                ministry={activeMinistry}
                president={presidentProfile}
                watermarkType="text"
                watermarkText="MCCOHASSO • OFFICIAL"
                routeToPresident={routeToPresident}
                presidentSigned={presidentSigned}
              />
            )}
          </div>
        )}

        {tab === 'student' && (
          <div className="grid-2">
            <div className="card">
              <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>Tuma Ombi / Malalamiko</h3>
              <form onSubmit={submitStudentCase}>
                <select value={stuCategory} onChange={(e) => setStuCategory(e.target.value)} style={{ marginBottom: 8 }}>
                  <option value="Academic">Academic</option>
                  <option value="Health">Health (Confidential)</option>
                  <option value="Social">Social / Welfare</option>
                </select>
                <input placeholder="Kichwa cha ombi" value={stuTitle} onChange={(e) => setStuTitle(e.target.value)} required style={{ marginBottom: 8 }} />
                <textarea placeholder="Maelezo kamili" value={stuDesc} onChange={(e) => setStuDesc(e.target.value)} required style={{ marginBottom: 8 }} />
                <button className="btn btn-primary" type="submit">Wasilisha</button>
              </form>
            </div>
            <div className="card">
              <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>Fuatilia Maombi Yangu</h3>
              {cases.map((c) => (
                <div key={c.id} style={{ borderBottom: '1px solid #ddd', padding: '8px 0' }}>
                  <strong>{c.id}</strong> — {c.title} <span className="badge">{c.workflow_stage}</span>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Mrejesho: {c.student_response || 'Unasubiri'}</div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input placeholder="Feedback baada ya kutatuliwa" value={stuFeedback} onChange={(e) => setStuFeedback(e.target.value)} />
                    <button className="btn btn-outline" onClick={() => void submitStudentFeedback(c.id)}>Tuma</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'parliament' && (
          <div className="card">
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>Bunge la Wanafunzi & Electronic Voting</h3>
            {!isStudent && (
              <form onSubmit={createMotion} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                <input placeholder="Hoja (Motion)" value={motionTitle} onChange={(e) => setMotionTitle(e.target.value)} required style={{ maxWidth: 280 }} />
                <input placeholder="Muhtasari" value={motionSummary} onChange={(e) => setMotionSummary(e.target.value)} required style={{ maxWidth: 340 }} />
                <button className="btn btn-primary" type="submit">Wasilisha Hoja</button>
              </form>
            )}
            <table>
              <thead><tr><th>Hoja</th><th>Yes</th><th>No</th><th>Abstain</th><th>Piga Kura</th></tr></thead>
              <tbody>
                {motions.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.title}</strong><div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{m.summary}</div></td>
                    <td>{m.votes_yes}</td>
                    <td>{m.votes_no}</td>
                    <td>{m.votes_abstain}</td>
                    <td style={{ display: 'flex', gap: 4 }}>
                      <button className="btn btn-primary" onClick={() => void voteMotion(m.id, 'votes_yes')}>Yes</button>
                      <button className="btn btn-danger" onClick={() => void voteMotion(m.id, 'votes_no')}>No</button>
                      <button className="btn btn-outline" onClick={() => void voteMotion(m.id, 'votes_abstain')}>Abstain</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'finance' && (
          <div className="card">
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>
              Wizara ya Fedha • Mapato: {incomeTotal.toLocaleString()} | Matumizi: {expenseTotal.toLocaleString()}
            </h3>
            {(sessionRole.role_code === 'finance' || isPresident) && (
              <form onSubmit={addFinanceTx} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <select value={txType} onChange={(e) => setTxType(e.target.value as 'income' | 'expense')} style={{ maxWidth: 140 }}>
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
                <input placeholder="Category" value={txCat} onChange={(e) => setTxCat(e.target.value)} style={{ maxWidth: 160 }} />
                <input type="number" placeholder="Amount TZS" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} required style={{ maxWidth: 160 }} />
                <input placeholder="Description" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} required style={{ flex: 1, minWidth: 200 }} />
                <button className="btn btn-primary" type="submit">Rekodi</button>
              </form>
            )}
            <table>
              <thead><tr><th>Aina</th><th>Kategoria</th><th>Kiasi</th><th>Maelezo</th><th>Idhini</th></tr></thead>
              <tbody>
                {finance.map((f) => (
                  <tr key={f.id}>
                    <td>{f.tx_type.toUpperCase()}</td>
                    <td>{f.category}</td>
                    <td>{Number(f.amount).toLocaleString()}</td>
                    <td>{f.description}</td>
                    <td><span className="badge">{f.approval_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'notifications' && (
          <div className="card">
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 10 }}>Notifications Centre</h3>
            {notifications.map((n) => (
              <div key={n.id} style={{ borderBottom: '1px solid #e2ece5', padding: '10px 0' }}>
                <strong>{n.title}</strong> <span className="badge">{n.category}</span>
                <p style={{ fontSize: '0.88rem' }}>{n.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="foot">© 2026 MCCOHASSO • React + TypeScript + Supabase Production</footer>
    </>
  );
}
