import React, { useState } from 'react'
import { IcConvert, IcUpscale, IcRename } from '../Icons'
import UpscaleStudio from './UpscaleStudio'
import ConvertStudio from './ConvertStudio'
import BatchRenameStudio from './BatchRenameStudio'

const TOOLS = [
  { k: 'convert', Icon: IcConvert, title: 'Convert', desc: 'Change the format or size of one picture or the whole folder.', Tool: ConvertStudio },
  { k: 'enlarge', Icon: IcUpscale, title: 'Enlarge', desc: 'Make a picture 2, 3 or 4 times bigger.', Tool: UpscaleStudio },
  { k: 'rename', Icon: IcRename, title: 'Rename', desc: 'Give every file in the folder a numbered name.', Tool: BatchRenameStudio }
]

/** Mounted only while the Tools tab is open, so each visit starts at the list. */
export default function UtilitiesPanel() {
  const [open, setOpen] = useState<string | null>(null)
  const Tool = TOOLS.find(t => t.k === open)?.Tool

  return (
    <aside className="panel">
      {Tool ? <Tool onBack={() => setOpen(null)} /> : (
        <section>
          <h2>Tools</h2>
          <div className="tool-list">
            {TOOLS.map(({ k, Icon, title, desc }) => (
              <button key={k} onClick={() => setOpen(k)}>
                <Icon />
                <span><b>{title}</b>{desc}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </aside>
  )
}
