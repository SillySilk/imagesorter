import React from 'react'

export default function BooksPanel() {
  return (
    <aside className="inspector">
      <div className="inspector-section">
        <h4>Book</h4>
        <div style={{ color: 'var(--text-mute)', fontFamily: 'var(--mono)', fontSize: 10 }}>No book open</div>
      </div>
    </aside>
  )
}
