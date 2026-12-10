'use client';

import { Permission, useCan } from '@parocare/permissions';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  NoAccessState,
  PageHeader,
  Pagination,
  StatusBadge,
} from '@parocare/ui';
import Link from 'next/link';
import { useState } from 'react';

import { useInbox, useMarkRead, useUnreadCount } from './api';
import { FollowUps } from './follow-ups';
import { categoryLabel, dateTime } from './format';
import { useSupportAccess } from '@/features/support/support-access-provider';

const PAGE_SIZE = 20;

function Inbox({ readOnly }: { readOnly: boolean }) {
  const [page, setPage] = useState(1);
  const inbox = useInbox(page, PAGE_SIZE);
  const markRead = useMarkRead();

  if (inbox.isPending) {
    return <LoadingState label="Loading notifications" />;
  }
  if (inbox.isError) {
    return <ErrorState message={inbox.error.message} onRetry={() => void inbox.refetch()} />;
  }
  if (inbox.data.items.length === 0) {
    return <EmptyState title="No notifications yet" />;
  }
  return (
    <>
      <ul aria-label="Notifications" className="divide-y rounded-lg border bg-card">
        {inbox.data.items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="flex min-w-0 flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={item.category === 'delivery' ? 'warning' : 'info'}>
                  {categoryLabel(item.category)}
                </StatusBadge>
                <span className={item.readAt ? '' : 'font-semibold'}>{item.title}</span>
                {item.readAt ? null : <span className="text-xs text-primary-hover">New</span>}
              </div>
              <p className="text-muted-foreground">{item.body}</p>
              <p className="text-xs text-muted-foreground">{dateTime(item.createdAt)}</p>
            </div>
            <div className="flex gap-2">
              {item.link && item.link !== '/notifications' ? (
                <Button asChild variant="outline" size="small">
                  <Link
                    href={item.link}
                    {...(readOnly ? {} : { onClick: () => markRead.mutate(item.id) })}
                    aria-label={`Open: ${item.title}`}
                  >
                    Open
                  </Link>
                </Button>
              ) : null}
              {item.readAt || readOnly ? null : (
                <Button
                  variant="ghost"
                  size="small"
                  aria-label={`Mark read: ${item.title}`}
                  onClick={() => markRead.mutate(item.id)}
                >
                  Mark read
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pagination {...inbox.data.pagination} onPageChange={setPage} />
    </>
  );
}

export function NotificationsPage() {
  const support = useSupportAccess();
  const readOnly = support.status === 'active';
  const canRead = useCan(Permission.notifications.inbox.read);
  const canFollowUp = useCan(Permission.notifications.deliveries.read);
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  return (
    <>
      <PageHeader
        title="Notifications"
        description="News about your work and anything that needs a call"
        action={
          unread.data?.unread && !readOnly ? (
            <Button variant="outline" onClick={() => markRead.mutate('all')}>
              Mark all read
            </Button>
          ) : null
        }
      />
      {canFollowUp ? <FollowUps /> : null}
      {canRead ? <Inbox readOnly={readOnly} /> : <NoAccessState />}
    </>
  );
}
