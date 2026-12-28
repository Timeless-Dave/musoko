-- The farmer's Musoko inbox hears about inquiries: one line when a buyer sends
-- one, and one when it is still waiting for a reply. The line names only what
-- was asked about (the excerpt); the buyer's contact stays in the inquiry.
alter table inbox_messages drop constraint inbox_messages_kind_check;
alter table inbox_messages add constraint inbox_messages_kind_check check (
  kind in ('welcome', 'ticket_received', 'ticket_reply', 'ticket_status', 'account_status', 'inquiry_received', 'inquiry_reminder')
);
