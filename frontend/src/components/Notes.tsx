import React from "react";

export default function Notes({ value, onChange }:{value:string; onChange:(v:string)=>void}) {
  return (
    <textarea
      value={value}
      onChange={e=>onChange(e.target.value)}
      placeholder="Author notes / directives (optional)"
      style={{width:"100%", minHeight:100, padding:8}}
    />
  );
}
