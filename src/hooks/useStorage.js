import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const StorageContext = createContext(null);

export function StorageProvider({ children }) {
  const [folders, setFolders]           = useState([]);
  const [notes, setNotes]               = useState({});
  const [savedSources, setSavedSources] = useState([]);
  const [pin, setPin]                   = useState(null);
  const [loaded, setLoaded]             = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [f, n, s, p] = await Promise.all([
          AsyncStorage.getItem('zen_folders'),
          AsyncStorage.getItem('zen_notes'),
          AsyncStorage.getItem('zen_saved_sources'),
          AsyncStorage.getItem('zen_pin'),
        ]);
        if (f) setFolders(JSON.parse(f));
        if (n) setNotes(JSON.parse(n));
        if (s) setSavedSources(JSON.parse(s));
        if (p) setPin(p);
      } catch (_) {}
      setLoaded(true);
    })();
  }, []);

  const persist = async (key, val) => { try { await AsyncStorage.setItem(key, JSON.stringify(val)); } catch(_){} };

  const saveFolders = (d) => { setFolders(d); persist('zen_folders', d); };
  const saveNotes   = (d) => { setNotes(d);   persist('zen_notes', d); };
  const saveSrc     = (d) => { setSavedSources(d); persist('zen_saved_sources', d); };

  const addFolder       = (name) => { const f={id:Date.now().toString(),name,createdAt:Date.now(),pinned:false}; saveFolders([...folders,f]); return f; };
  const renameFolder    = (id,name) => saveFolders(folders.map(f=>f.id===id?{...f,name}:f));
  const deleteFolder    = (id) => { saveFolders(folders.filter(f=>f.id!==id)); const n={...notes}; delete n[id]; saveNotes(n); };
  const togglePinFolder = (id) => saveFolders(folders.map(f=>f.id===id?{...f,pinned:!f.pinned}:f));

  const addNote = (folderId, name) => {
    const note={id:Date.now().toString(),folderId,name,content:'',transcript:'',attachments:[],recordings:[],inlineBlocks:[],tags:[],pinned:false,createdAt:Date.now(),updatedAt:Date.now()};
    saveNotes({...notes,[folderId]:[...(notes[folderId]||[]),note]});
    return note;
  };
  const renameNote    = (folderId,id,name) => saveNotes({...notes,[folderId]:(notes[folderId]||[]).map(n=>n.id===id?{...n,name}:n)});
  const deleteNote    = (folderId,id) => saveNotes({...notes,[folderId]:(notes[folderId]||[]).filter(n=>n.id!==id)});
  const updateNote    = (folderId,id,updates) => saveNotes({...notes,[folderId]:(notes[folderId]||[]).map(n=>n.id===id?{...n,...updates,updatedAt:Date.now()}:n)});
  const togglePinNote = (folderId,id) => saveNotes({...notes,[folderId]:(notes[folderId]||[]).map(n=>n.id===id?{...n,pinned:!n.pinned}:n)});

  const saveSource        = (src) => saveSrc([...savedSources,{...src,id:Date.now().toString(),savedAt:Date.now()}]);
  const deleteSavedSource = (id) => saveSrc(savedSources.filter(s=>s.id!==id));

  const setAppPin = async (p) => {
    setPin(p);
    if (p) await AsyncStorage.setItem('zen_pin', p);
    else await AsyncStorage.removeItem('zen_pin');
  };

  const getAllNotes = () => {
    const all = [];
    folders.forEach(f => { (notes[f.id]||[]).forEach(n => all.push({...n,folderName:f.name})); });
    return all;
  };

  if (!loaded) return null;

  return (
    <StorageContext.Provider value={{
      folders, notes, savedSources, pin,
      addFolder, renameFolder, deleteFolder, togglePinFolder,
      addNote, renameNote, deleteNote, updateNote, togglePinNote,
      saveSource, deleteSavedSource, setAppPin, getAllNotes,
    }}>
      {children}
    </StorageContext.Provider>
  );
}

export function useStorage() { return useContext(StorageContext); }
