import React, { useState, useMemo, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { AccountDeletionRequestItem } from '@/types';
import { AdminUser } from '../../types';
import { PlanData } from './PlanModal';
import { fetchPlansApi } from '@/services/planService';
import EmptyState from './EmptyState';
import UserDetailView from './UserDetailView';
import { FilterDropdown } from '@/components/common';

interface UserDirectoryProps {
  users: AdminUser[];
  plans?: PlanData[];
  deletionRequests?: AccountDeletionRequestItem[];
  onDeletionUpdated?: () => void | Promise<void>;
  onSuspendUser: (user: AdminUser) => void;
  onIssueRefund?: (user: AdminUser, amount: string) => void;
  onResetPassword?: (user: AdminUser) => void;
}

export default function UserDirectory({
  users,
  plans,
  deletionRequests,
  onDeletionUpdated,
  onSuspendUser,
  onIssueRefund = () => { },
  onResetPassword = () => { },
}: UserDirectoryProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlPlan = searchParams.get('plan');
  const urlFilter = searchParams.get('filter');
  const urlStatus = searchParams.get('status');

  const [availablePlans, setAvailablePlans] = useState<PlanData[]>(plans || []);

  // Directory Filters & Navigation State
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState(() => {
    if (urlPlan) return urlPlan;
    if (urlFilter === 'active') return '__active__';
    if (urlFilter === 'non-plan') return '__non_plan__';
    return 'All';
  });
  const [statusFilter, setStatusFilter] = useState(() => urlStatus || 'All');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);

  useEffect(() => {
    if (!selectedUserDetail) return;
    const latest = users.find((u) => u.id === selectedUserDetail.id);
    if (latest && latest !== selectedUserDetail) {
      setSelectedUserDetail(latest);
    }
  }, [users, selectedUserDetail]);

  const pageSize = 5;

  // Load plans from database if not passed or when updated
  useEffect(() => {
    if (plans && plans.length > 0) {
      setAvailablePlans(plans);
    } else {
      fetchPlansApi().then((data) => {
        if (data && data.length > 0) {
          setAvailablePlans(data);
        }
      });
    }
  }, [plans]);

  // Synchronize URL query parameters when navigating from dashboard KPI cards, plan cards, or notifications
  useEffect(() => {
    if (urlPlan) {
      setPlanFilter(urlPlan);
      setCurrentPage(1);
    } else if (urlFilter === 'active') {
      setPlanFilter('__active__');
      setCurrentPage(1);
    } else if (urlFilter === 'non-plan') {
      setPlanFilter('__non_plan__');
      setCurrentPage(1);
    }
    if (urlStatus) {
      setStatusFilter(urlStatus);
      setSelectedUserDetail(null);
      setCurrentPage(1);
    }
  }, [urlPlan, urlFilter, urlStatus]);

  // Dynamic plan options populated from database and active candidate records
  const planOptions = useMemo(() => {
    const map = new Map<string, string>(); // planName -> displayName

    // 1. Add all plans defined in database
    availablePlans.forEach((p) => {
      const label = p.duration
        ? (p.name.toLowerCase().includes(p.duration.toLowerCase())
          ? p.name
          : `${p.name} (${p.duration})`)
        : p.name;
      map.set(p.name, label);
    });

    // 2. Add any active plans present on registered candidates (e.g. custom or legacy)
    users.forEach((u) => {
      if (u.plan && u.plan !== 'None' && !map.has(u.plan)) {
        map.set(u.plan, u.plan);
      }
    });

    // 3. Fallbacks if no plans loaded yet
    if (map.size === 0) {
      map.set('Basic', 'Basic (1 Month)');
      map.set('Plus', 'Plus (3 Months)');
      map.set('Pro', 'Pro (6 Months)');
      map.set('Elite', 'Elite (1 Year)');
    }

    return Array.from(map.entries()).map(([value, label]) => ({
      value,
      label,
    }));
  }, [availablePlans, users]);

  // Multi-field search & filtering with dynamic plan matching
  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const filterNorm = planFilter.trim().toLowerCase();

    return users.filter((usr) => {
      // 1. Candidate search query matching
      const matchesSearch =
        !q ||
        usr.name.toLowerCase().includes(q) ||
        usr.email.toLowerCase().includes(q) ||
        usr.id.toLowerCase().includes(q);

      // 2. Status matching
      const matchesStatus = statusFilter === 'All' || usr.status === statusFilter;

      // 3. Plan matching
      let matchesPlan = true;
      if (planFilter === '__active__') {
        const userPlanNorm = (usr.plan || 'None').trim().toLowerCase();
        matchesPlan = userPlanNorm !== 'none' && usr.status === 'Active';
      } else if (planFilter === '__non_plan__') {
        const userPlanNorm = (usr.plan || 'None').trim().toLowerCase();
        matchesPlan = userPlanNorm === 'none' || usr.status === 'Expired';
      } else if (planFilter !== 'All') {
        const userPlan = (usr.plan || 'None').trim();
        const userPlanNorm = userPlan.toLowerCase();

        if (userPlanNorm === 'none') {
          matchesPlan = false;
        } else if (userPlanNorm === filterNorm) {
          // Direct exact match (e.g. "rohan" === "rohan", "Plus" === "plus")
          matchesPlan = true;
        } else {
          // Check if filter corresponds to a duration (e.g. "1 Month", "3 Months", "6 Months", "1 Year")
          const matchedByDuration = availablePlans.filter(
            (p) =>
              p.duration.toLowerCase() === filterNorm ||
              `${p.months} month`.toLowerCase() === filterNorm ||
              `${p.months} months`.toLowerCase() === filterNorm
          );
          if (matchedByDuration.some((p) => p.name.toLowerCase() === userPlanNorm)) {
            matchesPlan = true;
          } else if (
            filterNorm.includes(userPlanNorm) ||
            userPlanNorm.includes(filterNorm)
          ) {
            // Label contains match
            matchesPlan = true;
          } else {
            matchesPlan = false;
          }
        }
      }

      return matchesSearch && matchesPlan && matchesStatus;
    });
  }, [users, searchQuery, planFilter, statusFilter, availablePlans]);

  // Pagination calculation
  const totalPages = Math.ceil(filteredUsers.length / pageSize) || 1;
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const resetFilters = () => {
    setSearchQuery('');
    setPlanFilter('All');
    setStatusFilter('All');
    setCurrentPage(1);
    if (urlPlan || urlFilter) {
      router.replace('/users');
    }
  };

  // If a candidate is selected, display their full Detail View
  if (selectedUserDetail) {
    return (
      <UserDetailView
        user={selectedUserDetail}
        deletionRequests={deletionRequests}
        onDeletionUpdated={onDeletionUpdated}
        onBack={() => setSelectedUserDetail(null)}
        onSuspend={onSuspendUser}
        onIssueRefund={onIssueRefund}
        onResetPassword={onResetPassword}
      />
    );
  }

  return (
    <div className="glass-card" style={{ padding: 22 }}>
      {/* Header & Search Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >


        <input
          type="text"
          placeholder="Search name, email, or ID..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCurrentPage(1);
          }}
          className="glass-input w-full sm:w-[260px]"
          style={{
            padding: '8px 14px',
            fontSize: 13,
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 8,
            color: 'white',
          }}
        />
      </div>

      {/* Filter Controls Bar */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
          background: 'rgba(255,255,255,0.03)',
          padding: 12,
          borderRadius: 10,
          alignItems: 'center',
        }}
      >
        {/* Plan Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
            Plan:
          </label>
          <FilterDropdown
            aria-label="Filter by plan"
            value={
              planOptions.some((o) => o.value.toLowerCase() === planFilter.toLowerCase())
                ? (planOptions.find((o) => o.value.toLowerCase() === planFilter.toLowerCase())?.value ?? planFilter)
                : planFilter
            }
            onChange={(nextVal) => {
              setPlanFilter(nextVal);
              setCurrentPage(1);
              if (nextVal === 'All' && (urlPlan || urlFilter)) {
                router.replace('/users');
              }
            }}
            options={[
              { label: 'All Plans', value: 'All' },
              { label: 'Active Plan Members', value: '__active__' },
              { label: 'Non-Plan (Free & Expired)', value: '__non_plan__' },
              ...planOptions,
            ]}
            triggerStyle={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: 'white',
              padding: '6px 10px',
              borderRadius: 6,
              fontSize: 12,
            }}
          />
        </div>

        {/* Status Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <label style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
            Status:
          </label>
          <FilterDropdown
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(nextVal) => {
              setStatusFilter(nextVal);
              setCurrentPage(1);
            }}
            options={[
              { label: 'All Statuses', value: 'All' },
              { label: 'Active', value: 'Active' },
              { label: 'Pending Deletion', value: 'DELETION_PENDING' },
              { label: 'Deactivated', value: 'Deactivated' },
              { label: 'Deleted', value: 'Deleted' },
              { label: 'Suspended', value: 'Suspended' },
              { label: 'Expired', value: 'Expired' },
            ]}
            triggerStyle={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: 'white',
              padding: '6px 10px',
              borderRadius: 6,
              fontSize: 12,
            }}
          />
        </div>

        {/* Reset Button */}
        {(searchQuery || planFilter !== 'All' || statusFilter !== 'All') && (
          <button
            onClick={resetFilters}
            style={{
              fontSize: 11,
              background: 'none',
              border: 'none',
              color: '#ec4899',
              cursor: 'pointer',
              textDecoration: 'underline',
              fontWeight: 600,
            }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Candidates Table or Empty State */}
      {paginatedUsers.length === 0 ? (
        <EmptyState
          icon="🔍"
          title="No Candidates Found"
          description="No candidates match your current search query or active filter criteria."
          actionLabel="Reset Search & Filters"
          onAction={resetFilters}
        />
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
                textAlign: 'left',
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                    color: '#94a3b8',
                  }}
                >
                  <th style={{ padding: 10 }}>Candidate</th>
                  <th style={{ padding: 10 }}>Active Plan</th>
                  <th style={{ padding: 10 }}>Plan Expiry</th>
                  <th style={{ padding: 10 }}>Status</th>
                  <th style={{ padding: 10 }}>Joined Date</th>
                  <th style={{ padding: 10 }}>Total Spent</th>
                  <th style={{ padding: 10 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedUsers.map((usr) => (
                  <tr
                    key={usr.id}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                    }}
                  >
                    {/* Name & Email */}
                    <td style={{ padding: 10 }}>
                      <div style={{ fontWeight: 600, color: 'white' }}>{usr.name}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{usr.email}</div>
                    </td>

                    {/* Plan Badge */}
                    <td style={{ padding: 10, color: '#ec4899', fontWeight: 600 }}>
                      {usr.plan}
                    </td>

                    {/* Plan Expiry */}
                    <td
                      style={{
                        padding: 10,
                        color: '#fde047',
                        fontFamily: 'monospace',
                        fontSize: 12,
                      }}
                    >
                      {usr.planExpiry || 'N/A'}
                    </td>

                    {/* Status Badge */}
                    <td style={{ padding: 10 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: 11,
                            fontWeight: 600,
                            background:
                              usr.status === 'Active'
                                ? 'rgba(16, 185, 129, 0.15)'
                                : usr.status === 'Suspended' || usr.status === 'Deleted'
                                  ? 'rgba(239, 68, 68, 0.15)'
                                  : usr.status === 'DELETION_PENDING'
                                    ? 'rgba(245, 158, 11, 0.16)'
                                    : usr.status === 'Deactivated'
                                      ? 'rgba(249, 115, 22, 0.15)'
                                      : 'rgba(234, 179, 8, 0.15)',
                            color:
                              usr.status === 'Active'
                                ? '#34d399'
                                : usr.status === 'Suspended' || usr.status === 'Deleted'
                                  ? '#f87171'
                                  : usr.status === 'DELETION_PENDING'
                                    ? '#fbbf24'
                                    : usr.status === 'Deactivated'
                                      ? '#fb923c'
                                      : '#facc15',
                          }}
                        >
                          {usr.status === 'DELETION_PENDING' ? 'Pending Deletion' : usr.status}
                        </span>
                        {usr.status === 'DELETION_PENDING' && usr.scheduledDeletionAt && (
                          <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 600 }}>
                            Deletes {new Date(usr.scheduledDeletionAt).toLocaleDateString()}
                          </span>
                        )}
                        {usr.deletionStatus === 'Pending' && usr.status !== 'DELETION_PENDING' && (
                          <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 600 }}>
                            Deletion Pending
                          </span>
                        )}
                        {usr.status === 'Deleted' && usr.retentionUntil && (
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>
                            Retained until {usr.retentionUntil}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Joined Date */}
                    <td style={{ padding: 10, color: '#94a3b8' }}>{usr.joined}</td>

                    {/* Total Spent */}
                    <td style={{ padding: 10, fontWeight: 700, color: 'white' }}>
                      {usr.spent}
                    </td>

                    {/* Manage Button */}
                    <td style={{ padding: 10 }}>
                      <button
                        onClick={() => setSelectedUserDetail(usr)}
                        style={{
                          padding: '4px 12px',
                          fontSize: 11,
                          borderRadius: 6,
                          background: 'rgba(236, 72, 153, 0.15)',
                          border: '1px solid rgba(236, 72, 153, 0.3)',
                          color: '#f472b6',
                          cursor: 'pointer',
                          fontWeight: 600,
                        }}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div
            className="mt-[18px] flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3"
          >
            <span style={{ fontSize: 12, color: '#94a3b8' }}>
              Showing Page {currentPage} of {totalPages} ({filteredUsers.length} total candidates)
            </span>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                style={{
                  padding: '4px 12px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 6,
                  color: 'white',
                  cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                  opacity: currentPage === 1 ? 0.4 : 1,
                }}
              >
                Previous
              </button>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                style={{
                  padding: '4px 12px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 6,
                  color: 'white',
                  cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                  opacity: currentPage >= totalPages ? 0.4 : 1,
                }}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
