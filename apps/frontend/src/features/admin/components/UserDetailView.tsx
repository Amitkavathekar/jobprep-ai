import React, { useEffect, useState } from 'react';
import type { AccountDeletionRequestItem } from '@/types';
import { AdminUser } from '../../types';
import { fetchDeletionRequestsApi } from '@/services/adminUserService';

interface UserDetailViewProps {
  user: AdminUser;
  onBack: () => void;
  onSuspend: (user: AdminUser) => void;
  onIssueRefund?: (user: AdminUser, amount: string) => void;
  onResetPassword?: (user: AdminUser) => void;
  deletionRequests?: AccountDeletionRequestItem[];
  onDeletionUpdated?: () => void | Promise<void>;
}

export default function UserDetailView({
  user,
  onBack,
  onSuspend,
  deletionRequests,
}: UserDetailViewProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localRequests, setLocalRequests] = useState<AccountDeletionRequestItem[]>(
    deletionRequests || []
  );

  useEffect(() => {
    if (deletionRequests) {
      setLocalRequests(deletionRequests);
      return;
    }
    if (
      user.status === 'DELETION_PENDING' ||
      user.status === 'Deleted' ||
      (user.deletionStatus && user.deletionStatus !== 'None')
    ) {
      fetchDeletionRequestsApi()
        .then((res) => setLocalRequests(res.requests || []))
        .catch(() => {});
    }
  }, [deletionRequests, user.id, user.status, user.deletionStatus]);

  const userDeletionHistory = localRequests.filter(
    (r) =>
      r.userId === user.id ||
      r.userEmail?.toLowerCase() === user.email?.toLowerCase()
  );

  const handleToggleSuspend = () => {
    setIsSubmitting(true);
    try {
      onSuspend(user);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top Navigation & Back Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <button
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
            background: 'rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: 8,
            color: 'white',
            cursor: 'pointer',
          }}
        >
          ← Back to Candidates Directory
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>Account Status:</span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 700,
              background:
                user.status === 'Active'
                  ? 'rgba(16, 185, 129, 0.15)'
                  : user.status === 'Suspended' || user.status === 'Deleted'
                  ? 'rgba(239, 68, 68, 0.15)'
                  : user.status === 'DELETION_PENDING'
                  ? 'rgba(245, 158, 11, 0.16)'
                  : user.status === 'Deactivated'
                  ? 'rgba(249, 115, 22, 0.15)'
                  : 'rgba(234, 179, 8, 0.15)',
              color:
                user.status === 'Active'
                  ? '#34d399'
                  : user.status === 'Suspended' || user.status === 'Deleted'
                  ? '#f87171'
                  : user.status === 'DELETION_PENDING'
                  ? '#fbbf24'
                  : user.status === 'Deactivated'
                  ? '#fb923c'
                  : '#facc15',
              border: `1px solid ${
                user.status === 'Active'
                  ? 'rgba(16, 185, 129, 0.3)'
                  : user.status === 'Suspended' || user.status === 'Deleted'
                  ? 'rgba(239, 68, 68, 0.3)'
                  : user.status === 'DELETION_PENDING'
                  ? 'rgba(245, 158, 11, 0.35)'
                  : 'rgba(234, 179, 8, 0.3)'
              }`,
            }}
          >
            {user.status}
          </span>
        </div>
      </div>

      {/* Candidate Overview Card */}
      <div
        className="glass-card"
        style={{
          padding: 24,
          background: '#111026',
          borderRadius: 12,
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'white' }}>
                {user.name}
              </h2>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  background: 'rgba(236, 72, 153, 0.15)',
                  color: '#f472b6',
                }}
              >
                {user.plan}
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
              {user.email} &bull; Candidate ID: <code style={{ color: '#38bdf8' }}>{user.id}</code>
            </p>
          </div>
        </div>

        {/* Quick Metrics Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 14,
            marginTop: 12,
          }}
        >
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              Active Plan
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#ec4899', marginTop: 4 }}>
              {user.plan}
            </div>
            <div style={{ fontSize: 11, color: '#fde047', marginTop: 2, fontFamily: 'monospace' }}>
              Exp: {user.planExpiry || 'N/A'}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              Total Spent
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.spent || '₹0'}
            </div>
            <div style={{ fontSize: 11, color: '#34d399', marginTop: 2 }}>
              Verified via gateway
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              AI Mock Interviews
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.mockCount ?? 0}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              Completed sessions
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              padding: 14,
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>
              ATS Resume Scans
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'white', marginTop: 4 }}>
              {user.atsCount ?? 0}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              Diagnostics run
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Layout: Profile Information & Administrative Actions */}
      <div
        className="grid grid-cols-1 gap-5 lg:grid-cols-2"
      >
        {/* Profile Information */}
        <div
          className="glass-card"
          style={{
            padding: 22,
            background: '#111026',
            borderRadius: 12,
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: 'white' }}>
            Candidate Profile Information
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Full Name:</span>
              <span style={{ color: 'white', fontWeight: 600 }}>{user.name}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Email Address:</span>
              <span style={{ color: '#38bdf8', fontFamily: 'monospace', wordBreak: 'break-all' }}>{user.email}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Phone Number:</span>
              <span style={{ color: 'white' }}>{user.phone || 'N/A'}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Location:</span>
              <span style={{ color: 'white' }}>{user.location || 'N/A'}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Joined Date:</span>
              <span style={{ color: 'white' }}>{user.joined}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 8 }}>
              <span style={{ color: '#94a3b8' }}>Current Subscription:</span>
              <span style={{ color: '#ec4899', fontWeight: 600 }}>{user.plan}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', paddingTop: 4 }}>
              <span style={{ color: '#94a3b8' }}>Subscription Expiry:</span>
              <span style={{ color: '#fde047', fontFamily: 'monospace' }}>{user.planExpiry || 'N/A'}</span>
            </div>
          </div>
        </div>

        {/* Administrative Action Center */}
        <div
          className="glass-card"
          style={{
            padding: 22,
            background: '#111026',
            borderRadius: 12,
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: 'white' }}>
            Administrative Operations &amp; Actions
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* 1. Suspend / Reactivate */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', display: 'block', marginBottom: 8 }}>
                Account Access &amp; Security Status:
              </label>
              <button
                disabled={isSubmitting || user.status === 'Deleted' || user.status === 'DELETION_PENDING'}
                onClick={handleToggleSuspend}
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderRadius: 6,
                  background:
                    user.status === 'Suspended'
                      ? 'rgba(16, 185, 129, 0.2)'
                      : 'rgba(239, 68, 68, 0.2)',
                  border: `1px solid ${
                    user.status === 'Suspended'
                      ? 'rgba(16, 185, 129, 0.4)'
                      : 'rgba(239, 68, 68, 0.4)'
                  }`,
                  color: user.status === 'Suspended' ? '#34d399' : '#f87171',
                  cursor: user.status === 'Deleted' || user.status === 'DELETION_PENDING' ? 'not-allowed' : 'pointer',
                  opacity: user.status === 'Deleted' || user.status === 'DELETION_PENDING' ? 0.55 : 1,
                }}
              >
                {user.status === 'Deleted'
                  ? `Deleted (Retained until ${user.retentionUntil || '5-year policy'})`
                  : user.status === 'DELETION_PENDING'
                  ? 'Deletion Pending (30-Day Grace)'
                  : user.status === 'Suspended'
                  ? '✓ Reactivate Candidate Account'
                  : '⚠ Suspend Candidate Account'}
              </button>
            </div>

            {/* 2. Read-only Deletion & Recovery History */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 14, borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1', display: 'block', marginBottom: 8 }}>
                Account Deletion &amp; Recovery History (Read-Only):
              </label>

              {user.status === 'DELETION_PENDING' && (
                <div
                  style={{
                    marginBottom: userDeletionHistory.length > 0 ? 10 : 0,
                    padding: 10,
                    borderRadius: 6,
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                    fontSize: 12,
                    color: '#fde68a',
                    lineHeight: 1.5,
                  }}
                >
                  <div>
                    <strong>Status:</strong> Deletion Pending (30-Day Recovery Window)
                  </div>
                  <div>
                    <strong>Auto-Deletes On:</strong>{' '}
                    {user.scheduledDeletionAt
                      ? new Date(user.scheduledDeletionAt).toLocaleDateString()
                      : 'In 30 days'}
                  </div>
                  {user.deletionReason && (
                    <div style={{ color: '#cbd5e1', marginTop: 2 }}>
                      <strong>User Reason:</strong> {user.deletionReason}
                    </div>
                  )}
                  <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>
                    User can recover within 30 days; otherwise the system automatically deletes personal data after the grace period.
                  </div>
                </div>
              )}

              {userDeletionHistory.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {userDeletionHistory.map((item) => (
                    <div
                      key={item.requestId}
                      style={{
                        padding: 10,
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        fontSize: 12,
                        color: '#cbd5e1',
                        lineHeight: 1.5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <code style={{ fontSize: 11, color: '#94a3b8' }}>{item.requestId}</code>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 10,
                            fontWeight: 700,
                            background:
                              item.status === 'Pending'
                                ? 'rgba(245, 158, 11, 0.16)'
                                : item.status === 'Confirmed'
                                ? 'rgba(239, 68, 68, 0.16)'
                                : 'rgba(16, 185, 129, 0.16)',
                            color:
                              item.status === 'Pending'
                                ? '#fbbf24'
                                : item.status === 'Confirmed'
                                ? '#f87171'
                                : '#34d399',
                          }}
                        >
                          {item.status === 'Pending'
                            ? 'Pending Auto-Deletion'
                            : item.status === 'Confirmed'
                            ? 'Permanently Deleted'
                            : item.status === 'Recovered'
                            ? 'Recovered by User'
                            : item.status}
                        </span>
                      </div>
                      <div>Requested: {new Date(item.requestedAt).toLocaleString()}</div>
                      {item.status === 'Pending' && item.scheduledDeletionAt && (
                        <div style={{ color: '#fbbf24' }}>
                          Auto-Deletes On: {new Date(item.scheduledDeletionAt).toLocaleDateString()}
                        </div>
                      )}
                      {item.status === 'Recovered' && item.reviewedAt && (
                        <div style={{ color: '#34d399' }}>
                          Recovered On: {new Date(item.reviewedAt).toLocaleString()}
                        </div>
                      )}
                      {item.status === 'Confirmed' && item.reviewedAt && (
                        <div style={{ color: '#fca5a5' }}>
                          Deleted On: {new Date(item.reviewedAt).toLocaleString()}
                        </div>
                      )}
                      {item.reason && (
                        <div style={{ color: '#94a3b8', marginTop: 2 }}>
                          Reason: {item.reason}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                user.status !== 'DELETION_PENDING' && (
                  <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>
                    {user.status === 'Deleted'
                      ? `Account automatically permanently deleted${user.deletedAt ? ` on ${new Date(user.deletedAt).toLocaleDateString()}` : ''}.`
                      : 'No account deletion or recovery events recorded for this user.'}
                  </p>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
