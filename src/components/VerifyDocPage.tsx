import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  docRef: string;
  onClose: () => void;
}

export const VerifyDocPage: React.FC<Props> = ({ docRef, onClose }) => {
  const [record, setRecord] = useState<{
    id: string;
    ministry: string;
    reg: string;
    title: string;
    workflow_stage: string;
    doc_hash: string;
    created_label: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('cases')
        .select('id,ministry,reg,title,workflow_stage,doc_hash,created_label')
        .eq('id', docRef)
        .maybeSingle();
      setRecord(data);
      setLoading(false);
    })();
  }, [docRef]);

  return (
    <div className="card" style={{ maxWidth: 680, margin: '24px auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ color: 'var(--green-dark)' }}>Uthibitisho wa Nyaraka Rasmi (QR Verify)</h2>
        <button className="btn btn-outline" onClick={onClose}>Rudi</button>
      </div>
      {loading ? (
        <p>Inakagua kwenye hifadhidata...</p>
      ) : record ? (
        <div>
          <span className="badge">HALALI / VERIFIED</span>
          <p style={{ marginTop: 10 }}><strong>Ref:</strong> {record.id}</p>
          <p><strong>Wizara:</strong> {record.ministry.toUpperCase()}</p>
          <p><strong>Mwanafunzi:</strong> {record.reg}</p>
          <p><strong>Kichwa:</strong> {record.title}</p>
          <p><strong>Hatua:</strong> <span className="badge gold">{record.workflow_stage}</span></p>
          <p><strong>SHA-256:</strong> <code>{record.doc_hash || 'N/A'}</code></p>
          <p><strong>Tarehe:</strong> {record.created_label}</p>
        </div>
      ) : (
        <p className="badge red">Nyaraka haikupatikana au si halali.</p>
      )}
    </div>
  );
};
