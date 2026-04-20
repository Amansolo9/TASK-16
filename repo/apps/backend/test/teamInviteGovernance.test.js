import test from "node:test";
import assert from "node:assert/strict";
import {
  authHeaders,
  buildTestApp,
  createTeamWithOwner,
  createUser,
  ensureBaseRoles,
  login,
  resetDatabase
} from "./helpers/integration.js";

let app;

test.before(async () => {
  app = await buildTestApp();
});

test.beforeEach(async () => {
  await resetDatabase();
  await ensureBaseRoles();
});

test.after(async () => {
  await app.close();
});

test("invite create and cancel are restricted to team owner/manager", async () => {
  const ownerId = await createUser({ username: "invite-owner", displayName: "Invite Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "invite-member", displayName: "Invite Member", roles: ["participant"] });
  const candidateAId = await createUser({ username: "invite-candidate-a", displayName: "Invite Candidate A", roles: ["participant"] });
  const candidateBId = await createUser({ username: "invite-candidate-b", displayName: "Invite Candidate B", roles: ["participant"] });

  const teamId = await createTeamWithOwner({ ownerId, name: "Invite Governance Team" });
  const owner = await login(app, { username: "invite-owner", password: "password123456" });
  const member = await login(app, { username: "invite-member", password: "password123456" });

  const inviteMember = await app.inject({
    method: "POST",
    url: `/registration/teams/${teamId}/invite`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { invitedUserId: memberId }
  });
  assert.equal(inviteMember.statusCode, 200);

  const memberInvites = await app.inject({
    method: "GET",
    url: "/registration/team-invites/my",
    headers: authHeaders(member.cookie)
  });
  const acceptMemberInvite = await app.inject({
    method: "POST",
    url: `/registration/teams/invites/${memberInvites.json().items[0].id}/accept`,
    headers: { ...authHeaders(member.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(acceptMemberInvite.statusCode, 200);

  const ownerInvite = await app.inject({
    method: "POST",
    url: `/registration/teams/${teamId}/invite`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { invitedUserId: candidateAId }
  });
  assert.equal(ownerInvite.statusCode, 200);

  const memberInviteForbidden = await app.inject({
    method: "POST",
    url: `/registration/teams/${teamId}/invite`,
    headers: { ...authHeaders(member.cookie), "content-type": "application/json" },
    payload: { invitedUserId: candidateBId }
  });
  assert.equal(memberInviteForbidden.statusCode, 403);

  const teamInvites = await app.inject({
    method: "GET",
    url: `/registration/teams/${teamId}/invites`,
    headers: authHeaders(owner.cookie)
  });
  const pendingInvite = teamInvites.json().items.find((item) => item.invited_user_id === candidateAId && item.status === "pending");
  assert.ok(pendingInvite);

  const memberCancelForbidden = await app.inject({
    method: "DELETE",
    url: `/registration/teams/${teamId}/invites/${pendingInvite.id}`,
    headers: authHeaders(member.cookie)
  });
  assert.equal(memberCancelForbidden.statusCode, 403);

  const ownerCancel = await app.inject({
    method: "DELETE",
    url: `/registration/teams/${teamId}/invites/${pendingInvite.id}`,
    headers: authHeaders(owner.cookie)
  });
  assert.equal(ownerCancel.statusCode, 200);
  assert.equal(ownerCancel.json().ok, true);
});
