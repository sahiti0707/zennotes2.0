import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const THEMES = {
  // ── Dark & Moody ─────────────────────────────────────────────
  obsidian:     { group:'Dark & Moody', name:'Obsidian',       dot:'#888',    bg:'#1a1a1a', surface:'#222',    card:'#2a2a2a', border:'#363636', text:'#e2e2e2', textSub:'#666',    accent:'#999',    accentBg:'#2e2e2e', tag:'#333',    tagText:'#aaa'    },
  abyss:        { group:'Dark & Moody', name:'Abyss',          dot:'#4a90d8', bg:'#07090f', surface:'#0c1018', card:'#111928', border:'#192436', text:'#cee0f8', textSub:'#3a5878', accent:'#4a90d8', accentBg:'#0c1e34', tag:'#0e1c30', tagText:'#4a90d8' },
  espresso:     { group:'Dark & Moody', name:'Espresso',       dot:'#c8a878', bg:'#130e08', surface:'#1b1510', card:'#251c14', border:'#332416', text:'#e8dcc8', textSub:'#786050', accent:'#c8a878', accentBg:'#291c10', tag:'#2a1c10', tagText:'#c8a878' },
  dusk:         { group:'Dark & Moody', name:'Dusk',           dot:'#a870c0', bg:'#110d18', surface:'#191320', card:'#21192c', border:'#2e2038', text:'#e0cce8', textSub:'#705880', accent:'#a870c0', accentBg:'#261436', tag:'#281636', tagText:'#a870c0' },
  nebula:       { group:'Dark & Moody', name:'Nebula',         dot:'#8878d0', bg:'#09071a', surface:'#0f0d22', card:'#15132e', border:'#1e1c3c', text:'#d8d0f0', textSub:'#504870', accent:'#8878d0', accentBg:'#170e38', tag:'#180e38', tagText:'#8878d0' },
  rosenoir:     { group:'Dark & Moody', name:'Rose Noir',      dot:'#c07888', bg:'#0f090c', surface:'#170d12', card:'#1f1318', border:'#2c1c22', text:'#eedce0', textSub:'#806068', accent:'#c07888', accentBg:'#261018', tag:'#271018', tagText:'#c07888' },
  midnight:     { group:'Dark & Moody', name:'Midnight',       dot:'#c8a840', bg:'#070c18', surface:'#0d1424', card:'#131c32', border:'#1b2842', text:'#e8d8a8', textSub:'#4e6080', accent:'#c8a840', accentBg:'#131a28', tag:'#131a28', tagText:'#c8a840' },
  candle:       { group:'Dark & Moody', name:'Candle',         dot:'#d09840', bg:'#190f06', surface:'#211708', card:'#2b2010', border:'#3a2c18', text:'#f0e0c0', textSub:'#907860', accent:'#d09840', accentBg:'#2e1e08', tag:'#301e08', tagText:'#d09840' },
  voidtheme:    { group:'Dark & Moody', name:'Void',           dot:'#ffffff', bg:'#000000', surface:'#0a0a0a', card:'#111111', border:'#1e1e1e', text:'#ffffff', textSub:'#555',    accent:'#ffffff', accentBg:'#1a1a1a', tag:'#1a1a1a', tagText:'#888'    },
  obsidianfire: { group:'Dark & Moody', name:'Obsidian Fire',  dot:'#d84020', bg:'#0c0808', surface:'#140a0a', card:'#1c1010', border:'#281414', text:'#f8d8c8', textSub:'#785040', accent:'#d84020', accentBg:'#200a08', tag:'#200a08', tagText:'#d84020' },
  // ── Mid-tone ─────────────────────────────────────────────────
  steel:        { group:'Mid-tone',     name:'Steel',          dot:'#5888b0', bg:'#0f1318', surface:'#151b22', card:'#1d252e', border:'#26333e', text:'#c8d8e4', textSub:'#4e6070', accent:'#5888b0', accentBg:'#172030', tag:'#182030', tagText:'#5888b0' },
  ocean:        { group:'Mid-tone',     name:'Ocean',          dot:'#30a0c0', bg:'#050b12', surface:'#091220', card:'#0d1a2c', border:'#122236', text:'#b0d0e8', textSub:'#386080', accent:'#30a0c0', accentBg:'#081828', tag:'#081828', tagText:'#30a0c0' },
  fog:          { group:'Mid-tone',     name:'Fog',            dot:'#d0d0d0', bg:'#383838', surface:'#424242', card:'#4c4c4c', border:'#565656', text:'#f0f0f0', textSub:'#a0a0a0', accent:'#d0d0d0', accentBg:'#484848', tag:'#484848', tagText:'#c8c8c8' },
  slate:        { group:'Mid-tone',     name:'Slate',          dot:'#7898b8', bg:'#1a2030', surface:'#222a3a', card:'#2a3448', border:'#364050', text:'#d4dce8', textSub:'#5e7080', accent:'#7898b8', accentBg:'#222e40', tag:'#222e40', tagText:'#7898b8' },
  denim:        { group:'Mid-tone',     name:'Denim',          dot:'#5878c8', bg:'#0e1420', surface:'#141c2c', card:'#1a2438', border:'#223048', text:'#d0daf0', textSub:'#506080', accent:'#5878c8', accentBg:'#162038', tag:'#162038', tagText:'#5878c8' },
  blueprint:    { group:'Mid-tone',     name:'Blueprint',      dot:'#60a8e8', bg:'#0a1628', surface:'#0e2038', card:'#122848', border:'#183460', text:'#ddeeff', textSub:'#4878a8', accent:'#60a8e8', accentBg:'#0e2040', tag:'#0e2040', tagText:'#60a8e8' },
  // ── Light & Soft ─────────────────────────────────────────────
  nordic:       { group:'Light & Soft', name:'Nordic',         dot:'#5878a8', bg:'#edf0f4', surface:'#e2e8f0', card:'#ffffff', border:'#ccd4e2', text:'#2a3848', textSub:'#7080a0', accent:'#5878a8', accentBg:'#d8e4f2', tag:'#d8e4f2', tagText:'#5878a8' },
  parchment:    { group:'Light & Soft', name:'Parchment',      dot:'#806040', bg:'#f5f0e6', surface:'#ede8da', card:'#faf6ee', border:'#d6cbb4', text:'#2c2418', textSub:'#887860', accent:'#806040', accentBg:'#e8dec8', tag:'#e8dec8', tagText:'#806040' },
  studio:       { group:'Light & Soft', name:'Studio',         dot:'#404040', bg:'#f8f8f8', surface:'#f0f0f0', card:'#ffffff', border:'#e0e0e0', text:'#181818', textSub:'#888',    accent:'#404040', accentBg:'#eaeaea', tag:'#e8e8e8', tagText:'#404040' },
  sakura:       { group:'Light & Soft', name:'Sakura',         dot:'#c06070', bg:'#fef4f6', surface:'#fce6ec', card:'#fff8f9', border:'#f0ccd4', text:'#3a1820', textSub:'#a06878', accent:'#c06070', accentBg:'#fde0e8', tag:'#fde0e8', tagText:'#c06070' },
  sage:         { group:'Light & Soft', name:'Sage',           dot:'#4a7850', bg:'#f2f6f0', surface:'#e4eee2', card:'#fafcf8', border:'#c8dcc4', text:'#1c2e1c', textSub:'#688868', accent:'#4a7850', accentBg:'#daecda', tag:'#daecda', tagText:'#4a7850' },
  powder:       { group:'Light & Soft', name:'Powder',         dot:'#4878b0', bg:'#f0f6fc', surface:'#e2eef8', card:'#fafcff', border:'#c4d8f0', text:'#1c2c40', textSub:'#6888a8', accent:'#4878b0', accentBg:'#daeaf8', tag:'#daeaf8', tagText:'#4878b0' },
  honey:        { group:'Light & Soft', name:'Honey',          dot:'#c09020', bg:'#fdf4e0', surface:'#f8e8c0', card:'#fefaf0', border:'#e8d090', text:'#2a1e04', textSub:'#907830', accent:'#c09020', accentBg:'#f4e4b0', tag:'#f4e4b0', tagText:'#c09020' },
  cherry:       { group:'Light & Soft', name:'Cherry Blossom', dot:'#e05878', bg:'#fef8f8', surface:'#fceef0', card:'#fff4f4', border:'#f8d8dc', text:'#2a1018', textSub:'#b07888', accent:'#e05878', accentBg:'#fde8ec', tag:'#fde8ec', tagText:'#e05878' },
  lavmist:      { group:'Light & Soft', name:'Lavender Mist',  dot:'#a888cc', bg:'#f6f2fe', surface:'#ede8f8', card:'#fdfaff', border:'#d8ccee', text:'#1e1438', textSub:'#907898', accent:'#a888cc', accentBg:'#ede4f8', tag:'#ede4f8', tagText:'#8860b8' },
  ash:          { group:'Light & Soft', name:'Ash',            dot:'#606060', bg:'#f0eeea', surface:'#e6e2dc', card:'#faf8f4', border:'#d0c8c0', text:'#201c18', textSub:'#908880', accent:'#606060', accentBg:'#e0d8d0', tag:'#e0d8d0', tagText:'#404040' },
};

export const THEME_GROUPS = ['Dark & Moody', 'Mid-tone', 'Light & Soft'];

const ThemeContext = createContext(null);
export function ThemeProvider({ children }) {
  const [themeKey, setThemeKey] = useState('obsidian');
  useEffect(() => { AsyncStorage.getItem('zen_theme').then(k => { if (k && THEMES[k]) setThemeKey(k); }).catch(()=>{}); }, []);
  const setTheme = async (key) => { setThemeKey(key); try { await AsyncStorage.setItem('zen_theme', key); } catch(_){} };
  return <ThemeContext.Provider value={{ theme: THEMES[themeKey], themeKey, setTheme }}>{children}</ThemeContext.Provider>;
}
export function useTheme() { return useContext(ThemeContext); }
