//import React from "react";

export default function StoryBible({
  value, onChange
}:{ value:string; onChange:(v:string)=>void }) {
  return (
    <textarea
      value={value}
      onChange={e=>onChange(e.target.value)}
      placeholder="Story Bible (characters, relations, locations, threads, style cues)"
      style={{width:"100%", minHeight:240, padding:8}}
    />
  );
}
