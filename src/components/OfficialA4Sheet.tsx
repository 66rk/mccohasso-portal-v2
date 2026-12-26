import React from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { CaseRecord, MinistryProfile } from '../types/portal';

interface Props {
  record: CaseRecord;
  ministry: MinistryProfile;
  president?: MinistryProfile;
  watermarkType: 'text' | 'image';
  watermarkText: string;
  watermarkPhotoUrl?: string;
  bannerUrl?: string;
  stampUrl?: string;
  routeToPresident: boolean;
  presidentSigned: boolean;
}

export const OfficialA4Sheet: React.FC<Props> = ({
  record,
  ministry,
  president,
  watermarkType,
  watermarkText,
  watermarkPhotoUrl,
  bannerUrl,
  stampUrl,
  routeToPresident,
  presidentSigned
}) => {
  const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(record.id)}`;

  return (
    <div className="a4-sheet">
      <div className="wm-layer">
        {watermarkType === 'image' && watermarkPhotoUrl ? (
          <img src={watermarkPhotoUrl} alt="Watermark" style={{ maxWidth: 260, maxHeight: 260 }} />
        ) : (
          <span>{watermarkText || 'MCCOHASSO • OFFICIAL'}</span>
        )}
      </div>
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ textAlign: 'center', borderBottom: '2px solid var(--green)', paddingBottom: 10, marginBottom: 14 }}>
          {bannerUrl && <img src={bannerUrl} alt="Banner" style={{ maxHeight: 96, objectFit: 'contain' }} />}
          <h2 style={{ color: 'var(--green-dark)', marginTop: 6 }}>{ministry.name_sw}</h2>
          <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
            Ref: <strong>{record.id}</strong> • Stage: <strong>{record.workflow_stage}</strong> • {record.created_label}
          </div>
        </div>

        <p><strong>Mwanafunzi:</strong> {record.student_name} ({record.reg})</p>
        <p style={{ marginTop: 6 }}><strong>Kategoria:</strong> {record.category}</p>
        <p style={{ marginTop: 6 }}><strong>Kichwa:</strong> {record.title}</p>
        <p style={{ marginTop: 6 }}><strong>Maelezo:</strong> {record.description}</p>
        <p style={{ marginTop: 6 }}><strong>Mrejesho:</strong> {record.student_response || '-'}</p>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 28, flexWrap: 'wrap', gap: 18 }}>
          <div>
            <div className="sig-line" />
            <div style={{ fontWeight: 800, marginTop: 4 }}>{ministry.officer}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{ministry.name_sw} ({ministry.reg})</div>
          </div>

          {(routeToPresident || presidentSigned) && president && (
            <div>
              <div className="sig-line" />
              <div style={{ fontWeight: 800, color: 'var(--red)', marginTop: 4 }}>{president.officer}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Rais wa MCCOHASSO</div>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ textAlign: 'center' }}>
              <QRCodeCanvas value={verifyUrl} size={86} />
              <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 2 }}>Scan to Verify</div>
            </div>
            <div
              style={{
                width: 108,
                height: 108,
                border: '3px dashed var(--red)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--red)',
                fontWeight: 900,
                fontSize: '0.72rem',
                textAlign: 'center',
                whiteSpace: 'pre-line'
              }}
            >
              {stampUrl ? (
                <img src={stampUrl} alt="Seal" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                'MCCOHASSO\nSEAL'
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
