import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Dimensions } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';
import Svg, { Circle, Line, Text as SvgText, G } from 'react-native-svg';

const W = Dimensions.get('window').width;
const H = Dimensions.get('window').height * 0.65;

export default function GraphScreen({ navigation }) {
  const { theme } = useTheme();
  const { folders, notes } = useStorage();
  const [selected, setSelected] = useState(null);
  const s = makeStyles(theme);

  const { nodes, edges } = useMemo(() => {
    const nodes = [];
    const edges = [];

    // Folder nodes in a ring
    const fCount = folders.length;
    folders.forEach((f, i) => {
      const angle = (2 * Math.PI * i) / Math.max(fCount, 1) - Math.PI / 2;
      const r = Math.min(W, H) * 0.28;
      nodes.push({ id:'f_'+f.id, label:f.name, x: W/2 + r*Math.cos(angle), y: H/2 + r*Math.sin(angle), type:'folder', folderId:f.id });

      // Note nodes around their folder
      const folderNotes = notes[f.id] || [];
      folderNotes.forEach((n, j) => {
        const na = angle + (2*Math.PI*j/Math.max(folderNotes.length,1))*0.35 + 0.1;
        const nr = Math.min(W,H)*0.14;
        const nx = nodes[nodes.length-1].x + nr*Math.cos(na);
        const ny = nodes[nodes.length-1].y + nr*Math.sin(na);
        nodes.push({ id:'n_'+n.id, label:n.name, x:nx, y:ny, type:'note', folderId:f.id, noteId:n.id });
        edges.push({ from:'f_'+f.id, to:'n_'+n.id });

        // Link edges: detect [[NoteName]] links
        const links = [...(n.content||'').matchAll(/\[\[([^\]]+)\]\]/g)].map(m=>m[1].toLowerCase());
        if (links.length) {
          folders.forEach(f2 => { (notes[f2.id]||[]).forEach(n2 => {
            if (links.includes(n2.name.toLowerCase()) && n2.id !== n.id)
              edges.push({ from:'n_'+n.id, to:'n_'+n2.id, linked:true });
          }); });
        }
      });
    });
    return { nodes, edges };
  }, [folders, notes]);

  const getNode = id => nodes.find(n=>n.id===id);
  const sel = selected ? nodes.find(n=>n.id===selected) : null;

  return (
    <View style={s.root}>
      <StatusBar barStyle={theme.bg<'#888'?'light-content':'dark-content'}/>
      <View style={s.header}>
        <TouchableOpacity onPress={()=>navigation.goBack()} style={s.back}><Text style={s.backTxt}>‹</Text></TouchableOpacity>
        <Text style={s.title}>Note Graph</Text>
        <Text style={s.sub}>{nodes.length} nodes</Text>
      </View>

      <View style={s.canvas}>
        {nodes.length === 0
          ? <View style={s.empty}><Text style={s.emptyTxt}>Create folders and notes to see the graph</Text></View>
          : <Svg width={W} height={H}>
              {edges.map((e,i) => {
                const a = getNode(e.from), b = getNode(e.to);
                if (!a||!b) return null;
                return <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={e.linked?theme.accent:theme.border}
                  strokeWidth={e.linked?1.5:1} strokeOpacity={e.linked?0.8:0.4}
                  strokeDasharray={e.linked?'4,3':undefined}/>;
              })}
              {nodes.map(n => (
                <G key={n.id} onPress={()=>setSelected(selected===n.id?null:n.id)}>
                  <Circle cx={n.x} cy={n.y}
                    r={n.type==='folder'?18:10}
                    fill={n.id===selected?theme.accent:n.type==='folder'?theme.surface:theme.card}
                    stroke={n.type==='folder'?theme.accent:theme.border}
                    strokeWidth={n.id===selected?2.5:1.5}/>
                  <SvgText x={n.x} y={n.y+(n.type==='folder'?26:18)}
                    textAnchor="middle" fontSize={n.type==='folder'?10:8}
                    fill={theme.textSub} fontWeight={n.type==='folder'?'600':'400'}>
                    {n.label.length>12?n.label.slice(0,11)+'…':n.label}
                  </SvgText>
                </G>
              ))}
            </Svg>
        }
      </View>

      {sel && (
        <View style={s.infoCard}>
          <Text style={s.infoType}>{sel.type==='folder'?'Folder':'Note'}</Text>
          <Text style={s.infoName}>{sel.label}</Text>
          {sel.type==='note' && (
            <TouchableOpacity style={s.openBtn} onPress={()=>navigation.navigate('Note',{folderId:sel.folderId,noteId:sel.noteId,noteName:sel.label})}>
              <Text style={s.openBtnTxt}>Open Note</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={s.legend}>
        <View style={s.legendRow}><View style={[s.legendDot,{backgroundColor:theme.surface,borderColor:theme.accent}]}/><Text style={s.legendTxt}>Folder</Text></View>
        <View style={s.legendRow}><View style={[s.legendDot,{backgroundColor:theme.card,borderColor:theme.border}]}/><Text style={s.legendTxt}>Note</Text></View>
        <View style={s.legendRow}><View style={[s.legendLine,{backgroundColor:theme.accent}]}/><Text style={s.legendTxt}>[[ ]] link</Text></View>
      </View>
    </View>
  );
}

const makeStyles = t => StyleSheet.create({
  root:       { flex:1, backgroundColor:t.bg },
  header:     { flexDirection:'row', alignItems:'center', paddingHorizontal:16, paddingTop:56, paddingBottom:12, borderBottomWidth:1, borderColor:t.border, gap:12 },
  back:       { width:36, height:36, justifyContent:'center' },
  backTxt:    { fontSize:28, color:t.text, lineHeight:34 },
  title:      { flex:1, fontSize:17, fontWeight:'700', color:t.text },
  sub:        { fontSize:11, color:t.textSub },
  canvas:     { flex:1 },
  empty:      { flex:1, justifyContent:'center', alignItems:'center', padding:40 },
  emptyTxt:   { fontSize:14, color:t.textSub, textAlign:'center', lineHeight:22 },
  infoCard:   { margin:16, padding:14, backgroundColor:t.card, borderRadius:12, borderWidth:1, borderColor:t.border },
  infoType:   { fontSize:10, fontWeight:'700', color:t.accent, letterSpacing:1.2, textTransform:'uppercase', marginBottom:3 },
  infoName:   { fontSize:15, fontWeight:'600', color:t.text },
  openBtn:    { marginTop:10, backgroundColor:t.accent, borderRadius:10, padding:10, alignItems:'center' },
  openBtnTxt: { color:t.bg, fontWeight:'700', fontSize:13 },
  legend:     { flexDirection:'row', gap:16, paddingHorizontal:16, paddingBottom:20, justifyContent:'center' },
  legendRow:  { flexDirection:'row', alignItems:'center', gap:5 },
  legendDot:  { width:10, height:10, borderRadius:5, borderWidth:1.5 },
  legendLine: { width:16, height:2, borderRadius:1 },
  legendTxt:  { fontSize:11, color:t.textSub },
});
