import React from "react";

export default function StatTile({ num, label }) {
  return (
    <div className="stat-tile">
      <div className="stat-num">{num ?? 0}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
