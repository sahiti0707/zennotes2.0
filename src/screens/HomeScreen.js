import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, Modal, Alert, StatusBar, Pressable, ScrollView } from 'react-native';
import { useTheme, THEMES, THEME_GROUPS } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';

export default function HomeScreen({ navigation }) {
  const { theme, themeKey, setTheme } = useTheme();
  const { folders, notes, addFolder, renameFolder, deleteFolder, togglePinFolder, pin, setAppPin } = useStorage();
  const [showNew, setShowNew]       = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [newName, setNewName]       = useState('');
  const [renaming, setRenaming]     = useState(null);
  const [renameText, setRenameText] = useState('');
  const [newPin, setNewPin]         = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinStep, setPinStep]       = useState(1);
  const s = makeStyles(theme);

  const sorted = [...folders].sort((a,b) => (b.pinned?1:0)-(a.pinned?1:0));

  const handleAdd = () => { if(!newName.trim()) return; addFolder(newName.trim()); setNewName(''); setShowNew(false); };
  const handleLP  = (f) => Alert.alert(f.name, null, [
    { text: f.pinned ? 'Unpin' : 'Pin', onPress: () => togglePinFolder(f.id) },
    { text: 'Rename', onPress: () => { setRenaming(f); setRenameText(f.name); } },
    { text: 'Delete', style:'destructive', onPress: () => deleteFolder(f.id) },
    { text: 'Cancel', style:'cancel' },
  ]);
  const handleRename = () => { if(!renameText.trim()) return; renameFolder(renaming.id, renameText.trim()); setRenaming(null); };

  const handlePinSetup = () => {
    if (pin) { Alert.alert('Remove PIN?', null, [{ text:'Cancel', style:'cancel' }, { text:'Remove', style:'destructive', onPress:()=>setAppPin(null) }]); return; }
    setPinStep(1); setNewPin(''); setConfirmPin(''); setShowPinSetup(true);
  };
  const handlePinNext = () => {
    if (pinStep===1) { if(newPin.length<4){Alert.alert('PIN must be at least 4 digits');return;} setPinStep(2); }
    else { if(newPin!==confirmPin){Alert.alert('PINs do not match');setConfirmPin('');return;} setAppPin(newPin); setShowPinSetup(false); Alert.alert('PIN set','Your app is now protected.'); }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle={theme.bg<'#888'?'light-content':'dark-content'} />
      <View style={s.header}>
        <Text style={s.title}>Zen Notes</Text>
        <View style={s.headerRight}>
          <TouchableOpacity style={s.pill} onPress={()=>navigation.navigate('Search')}><Text style={s.pillTxt}>Search</Text></TouchableOpacity>
          <TouchableOpacity style={s.pill} onPress={()=>navigation.navigate('Library')}><Text style={s.pillTxt}>Library</Text></TouchableOpacity>
          <TouchableOpacity style={s.pill} onPress={()=>navigation.navigate('AiChat')}><Text style={s.pillTxt}>AI</Text></TouchableOpacity>
          <TouchableOpacity style={s.pill} onPress={()=>navigation.navigate('Graph')}><Text style={s.pillTxt}>Graph</Text></TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={()=>setShowThemes(true)}><Text style={s.iconBtnTxt}>◐</Text></TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={handlePinSetup}><Text style={s.iconBtnTxt}>{pin?'·':'○'}</Text></TouchableOpacity>
        </View>
      </View>

      <FlatList data={sorted} keyExtractor={f=>f.id} contentContainerStyle={s.list}
        ListEmptyComponent={<View style={s.empty}><Text style={s.emptyTitle}>No folders yet</Text><Text style={s.emptySub}>Tap + to create one</Text></View>}
        renderItem={({item}) => (
          <TouchableOpacity style={[s.card, item.pinned&&s.cardPinned]}
            onPress={()=>navigation.navigate('Folder',{folderId:item.id,folderName:item.name})}
            onLongPress={()=>handleLP(item)} activeOpacity={0.7}>
            {item.pinned&&<View style={s.pinDot}/>}
            <View style={s.cardAccent}/>
            <View style={s.cardBody}>
              <Text style={s.cardTitle}>{item.name}</Text>
              <Text style={s.cardSub}>{(notes[item.id]||[]).length} notes</Text>
            </View>
            <Text style={s.chevron}>›</Text>
          </TouchableOpacity>
        )}
      />

      <TouchableOpacity style={s.fab} onPress={()=>setShowNew(true)}><Text style={s.fabTxt}>+</Text></TouchableOpacity>

      {/* New Folder */}
      <Modal visible={showNew} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setShowNew(false)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>New Folder</Text>
            <TextInput style={s.input} placeholder="Folder name..." placeholderTextColor={theme.textSub} value={newName} onChangeText={setNewName} autoFocus onSubmitEditing={handleAdd}/>
            <View style={s.row}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setShowNew(false)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={handleAdd}><Text style={s.btnPriT}>Create</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Rename */}
      <Modal visible={!!renaming} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setRenaming(null)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>Rename Folder</Text>
            <TextInput style={s.input} value={renameText} onChangeText={setRenameText} autoFocus placeholderTextColor={theme.textSub} onSubmitEditing={handleRename}/>
            <View style={s.row}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setRenaming(null)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={handleRename}><Text style={s.btnPriT}>Rename</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* PIN Setup */}
      <Modal visible={showPinSetup} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setShowPinSetup(false)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>{pinStep===1?'Set PIN':'Confirm PIN'}</Text>
            <Text style={s.modalSub}>{pinStep===1?'Choose a 4–6 digit PIN':'Enter the same PIN again'}</Text>
            <TextInput style={[s.input,{letterSpacing:8,textAlign:'center',fontSize:22}]}
              value={pinStep===1?newPin:confirmPin}
              onChangeText={pinStep===1?setNewPin:setConfirmPin}
              keyboardType="number-pad" secureTextEntry maxLength={6} autoFocus
              onSubmitEditing={handlePinNext}/>
            <View style={s.row}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setShowPinSetup(false)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={handlePinNext}><Text style={s.btnPriT}>{pinStep===1?'Next':'Set PIN'}</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Theme Picker */}
      <Modal visible={showThemes} transparent animationType="slide">
        <Pressable style={s.overlay} onPress={()=>setShowThemes(false)}>
          <Pressable style={s.themePanel}>
            <Text style={s.modalTitle}>Theme</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {THEME_GROUPS.map(group=>(
                <View key={group}>
                  <Text style={s.groupLabel}>{group}</Text>
                  {Object.entries(THEMES).filter(([,t])=>t.group===group).map(([key,t])=>(
                    <TouchableOpacity key={key} style={[s.themeRow,themeKey===key&&{backgroundColor:theme.accentBg}]} onPress={()=>{setTheme(key);setShowThemes(false);}}>
                      <View style={[s.themeDot,{backgroundColor:t.dot}]}/>
                      <Text style={[s.themeName,themeKey===key&&{color:theme.accent,fontWeight:'700'}]}>{t.name}</Text>
                      {themeKey===key&&<Text style={[s.tick,{color:theme.accent}]}>✓</Text>}
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const makeStyles = (t) => StyleSheet.create({
  root:       { flex:1, backgroundColor:t.bg },
  header:     { paddingHorizontal:16, paddingTop:60, paddingBottom:16 },
  title:      { fontSize:26, fontWeight:'700', color:t.text, letterSpacing:-0.5, marginBottom:12 },
  headerRight:{ flexDirection:'row', gap:6, alignItems:'center', flexWrap:'wrap' },
  pill:       { paddingHorizontal:12, paddingVertical:6, borderRadius:14, backgroundColor:t.surface },
  pillTxt:    { fontSize:12, color:t.textSub, fontWeight:'500' },
  iconBtn:    { width:32, height:32, borderRadius:16, backgroundColor:t.surface, justifyContent:'center', alignItems:'center' },
  iconBtnTxt: { fontSize:14, color:t.text },
  list:       { padding:16, paddingBottom:100 },
  card:       { flexDirection:'row', alignItems:'center', backgroundColor:t.card, borderRadius:12, padding:16, marginBottom:8, borderWidth:1, borderColor:t.border },
  cardPinned: { borderColor:t.accent },
  pinDot:     { position:'absolute', top:10, right:10, width:6, height:6, borderRadius:3, backgroundColor:t.accent },
  cardAccent: { width:3, height:36, borderRadius:2, backgroundColor:t.accent, marginRight:14 },
  cardBody:   { flex:1 },
  cardTitle:  { fontSize:15, fontWeight:'600', color:t.text },
  cardSub:    { fontSize:12, color:t.textSub, marginTop:2 },
  chevron:    { fontSize:20, color:t.textSub },
  empty:      { alignItems:'center', paddingTop:80 },
  emptyTitle: { fontSize:17, fontWeight:'600', color:t.text },
  emptySub:   { fontSize:13, color:t.textSub, marginTop:6 },
  fab:        { position:'absolute', bottom:32, right:24, width:52, height:52, borderRadius:26, backgroundColor:t.accent, justifyContent:'center', alignItems:'center', elevation:4 },
  fabTxt:     { fontSize:26, color:t.bg, fontWeight:'300', lineHeight:30 },
  overlay:    { flex:1, backgroundColor:'rgba(0,0,0,0.55)', justifyContent:'center', alignItems:'center' },
  modal:      { backgroundColor:t.card, borderRadius:16, padding:22, width:'85%' },
  modalTitle: { fontSize:17, fontWeight:'700', color:t.text, marginBottom:6 },
  modalSub:   { fontSize:13, color:t.textSub, marginBottom:14 },
  input:      { backgroundColor:t.surface, borderRadius:10, padding:13, fontSize:15, color:t.text, borderWidth:1, borderColor:t.border, marginBottom:14 },
  row:        { flexDirection:'row', gap:10 },
  btnSec:     { flex:1, padding:13, borderRadius:10, backgroundColor:t.surface, alignItems:'center' },
  btnSecT:    { color:t.textSub, fontWeight:'600', fontSize:14 },
  btnPri:     { flex:1, padding:13, borderRadius:10, backgroundColor:t.accent, alignItems:'center' },
  btnPriT:    { color:t.bg, fontWeight:'700', fontSize:14 },
  themePanel: { backgroundColor:t.card, borderRadius:16, padding:22, width:'88%', maxHeight:'80%' },
  groupLabel: { fontSize:10, fontWeight:'700', color:t.textSub, letterSpacing:1.4, textTransform:'uppercase', marginTop:16, marginBottom:6 },
  themeRow:   { flexDirection:'row', alignItems:'center', paddingVertical:10, paddingHorizontal:10, borderRadius:10, marginBottom:2 },
  themeDot:   { width:11, height:11, borderRadius:6, marginRight:12 },
  themeName:  { flex:1, fontSize:14, color:t.text },
  tick:       { fontSize:14, fontWeight:'700' },
});
