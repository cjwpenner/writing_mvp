import React from "react";

export default function ContextInspector({
  value, refresh
}:{ value:string; refresh:()=>void }) {
  return (
    <div>
      <button onClick={refresh}>Refresh Context Preview</button>
      <pre style={{whiteSpace:"pre-wrap", background:"#fafafa", border:"1px solid #eee", padding:8, minHeight:160}}>
        {value || "No preview yet."}
      </pre>
    </div>
  );
}
