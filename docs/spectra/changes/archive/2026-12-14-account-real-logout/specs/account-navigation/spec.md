## ADDED Requirements

### Requirement: Logout signs the user out

Clicking 登出 on account home SHALL call `useAuth().signOut()` and navigate with history replace to `/login` without a `from` location state, so the next user who signs in lands on `/` rather than on the previous user's account pages. No confirmation dialog SHALL open.

#### Scenario: Click logout

- **WHEN** user 9 is signed in and clicks 登出 on account home
- **THEN** `useAuth().signOut()` is called once, the location is `/login`, and the location state has no `from`

## REMOVED Requirements

### Requirement: Logout placeholder before login exists

**Reason**: The shared shell now provides `useAuth().signOut()` and redirects signed-out visitors to `/login`, so logout can work for real.
**Migration**: Use the 登出 button on account home; it signs the user out and opens `/login` (see Logout signs the user out).
