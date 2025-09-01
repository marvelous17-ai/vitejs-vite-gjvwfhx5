import React from 'react';
export default function TopBar({ users, currentUserId, setCurrentUserId }) {
  const currentUser = users.find((u) => u.id === currentUserId) || null;
  return (
    <div className="topbar">
      <div className="brand">BizInventory Prototype</div>
      <div className="top-right">
        <select
          value={currentUserId}
          onChange={(e) => setCurrentUserId(Number(e.target.value))}
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.roles.join(',')}) {u.isActive ? '' : '[inactive]'}
            </option>
          ))}
        </select>
        <div className="user-badge">
          {currentUser ? currentUser.name : 'No user'}
        </div>
      </div>
    </div>
  );
}
