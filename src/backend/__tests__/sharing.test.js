const mockRpc = jest.fn(async () => ({ data: 'ok', error: null }));

jest.mock('../supabase', () => ({ kitchen: { rpc: (...args) => mockRpc(...args) } }));
jest.unmock('../sharing');

const sharing = jest.requireActual('../sharing');

beforeEach(() => mockRpc.mockClear());

it.each([
  ['shareLink', ['partner'], 'share_link', { p_kind: 'partner', p_event: '', p_reset: false }],
  ['joinShare', ['tok'], 'join_share', { p_token: 'tok' }],
  [
    'inviteByEmail',
    ['event', 'e1', 'sam@example.com'],
    'invite_by_email',
    { p_kind: 'event', p_event: 'e1', p_email: 'sam@example.com', p_can_edit: true },
  ],
  ['acceptMyInvites', [], 'accept_my_invites', {}],
  ['sharingPeople', ['event', 'e1'], 'sharing_people', { p_kind: 'event', p_event: 'e1' }],
  [
    'setSharing',
    ['partner', '', { user_id: 'u2', email: 'sam@example.com' }, { canEdit: false }],
    'set_sharing',
    {
      p_kind: 'partner',
      p_event: '',
      p_user: 'u2',
      p_email: null,
      p_can_edit: false,
      p_remove: false,
    },
  ],
  [
    'setSharing',
    ['event', 'e1', { pending: true, email: 'jo@example.com' }, { remove: true }],
    'set_sharing',
    {
      p_kind: 'event',
      p_event: 'e1',
      p_user: null,
      p_email: 'jo@example.com',
      p_can_edit: null,
      p_remove: true,
    },
  ],
])('%s asks the database, which decides', async (name, args, fn, sent) => {
  await expect(sharing[name](...args)).resolves.toBe('ok');
  expect(mockRpc).toHaveBeenCalledWith(fn, sent);
});

it('lists no shares as an empty list, and passes a refusal on', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: null });
  await expect(sharing.myShares()).resolves.toEqual([]);
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'No such link.', code: 'P0001' } });
  await expect(sharing.joinShare('x')).rejects.toMatchObject({
    message: 'No such link.',
    code: 'P0001',
  });
  expect(sharing.joinUrl('tok')).toMatch(/\/join\/tok$/);
});
