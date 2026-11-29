/**
 * @file complaintFieldExtractionService.js
 * @description Feature 6: Intelligent Complaint Field Extraction Service for NagarMitra AI.
 * Converts natural & code-mixed voice transcripts into a structured, editable complaint draft.
 *
 * Implements:
 * - Deterministic, explainable keyword and entity extraction across EN, TA, KN, HI
 * - Existing NagarMitra category IDs ('roads', 'garbage', 'water', 'drainage', 'streetlights', 'infrastructure', 'other')
 * - Problem type identification (Pothole, Waste not collected, Pipe burst, Blocked drain, Light not working, etc.)
 * - Strict no-hallucination safeguards: missing district, village, and landmark remain strictly null
 * - Zero hallucinated GPS coordinates
 * - Verbatim preservation of original citizen description without rewriting or translation
 * - Explainable confidence metrics and missingFields tracking
 * - Manual input priority merging (manual citizen edits are never overwritten)
 */

import { DISTRICT_MASTER_DATA, getVillagesForDistrict, isValidDistrictVillage } from '../models/locationMaster.js';
import { CATEGORIES } from '../models/schema.js';

// ============================================================================
// CATEGORY AND PROBLEM TYPE PATTERNS (Multilingual & Code-Mixed)
// ============================================================================

export const CATEGORY_DEFINITIONS = {
  ROADS: {
    id: CATEGORIES.ROADS.id, // 'roads'
    name: CATEGORIES.ROADS.name,
    keywords: [
      /\b(road|roads|pavement|tar\s*road|asphalt|crater|craters|pothole|potholes|highway)\b/i,
      /\b(street|streets)\b(?!\s*(?:light|lights|lamp|lamps|pole|poles|line|lines))/i,
      /(ரோடு|சாலை|குண்டும்\s*குழியு|குண்டு\s*குழி|பள்ளம்|சாலை\s*சேதம்|ரோடு\s*மோசம்)/u,
      /(தெரு)(?!\s*விளக்கு)/u,
      /(ರಸ್ತೆ|ಗುಂಡಿ|ಹಾಳಾದ\s*ರಸ್ತೆ)/u,
      /(ಬೀದಿ)(?!\s*ದೀಪ)/u,
      /(सड़क)(?!\s*की\s*बत्ती)/u,
      /(गड्ढा|गड्ढे|सड़क\s*खराब|टूटी\s*सड़क|रास्ता)/u,
    ],
    problemTypes: [
      {
        type: 'Pothole',
        patterns: [
          /\b(pothole|potholes|crater|craters)\b/i,
          /(குண்டும்\s*குழியு|குண்டு\s*குழி|பள்ளம்)/u,
          /(ಗುಂಡಿ)/u,
          /(गड्ढा|गड्ढे)/u,
        ],
        title: 'Road damaged with potholes',
      },
      {
        type: 'Broken road',
        patterns: [
          /\b(broken\s+road|road\s+broken|broken\s+street)\b/i,
          /(உடைந்த\s*சாலை|உடைந்த\s*ரோடு)/u,
          /(ಮುರಿದ\s*ರಸ್ತೆ)/u,
          /(टूटी\s*सड़क)/u,
        ],
        title: 'Broken road condition',
      },
      {
        type: 'Road obstruction',
        patterns: [
          /\b(road\s+obstruction|obstruction|blocked\s+road|road\s+block)\b/i,
          /(சாலை\s*தடை|ரோடு\s*அடைப்பு)/u,
          /(ರಸ್ತೆ\s*ತಡೆ)/u,
          /(सड़क\s*अवरोध|सड़क\s*बंद)/u,
        ],
        title: 'Road obstruction issue',
      },
      {
        type: 'Road damage',
        patterns: [
          /\b(road\s+damage|damaged\s+road|badly\s+damaged|damaged\s+street)\b/i,
          /(மோசமா\s*இருக்கு|ரொம்ப\s*மோசம்|சாலை\s*சேதம்|ரோடு\s*மோசம்)/u,
          /(ತುಂಬಾ\s*ಕೆಟ್ಟಾಗಿದೆ|ಹಾಳಾಗಿದೆ)/u,
          /(सड़क\s*खराब|बहुत\s*खराब)/u,
        ],
        title: 'Road damage issue',
      },
    ],
    defaultTitle: 'Road damage issue',
    defaultProblemType: 'Road damage',
  },

  GARBAGE: {
    id: CATEGORIES.GARBAGE.id, // 'garbage'
    name: CATEGORIES.GARBAGE.name,
    keywords: [
      /\b(garbage|waste|trash|dustbin|bin|dump|litter|rubbish|dumpyard)\b/i,
      /(குப்பை|குப்பைத்தொட்டி|கழிவு(?!நீர்)|குப்பை\s*எடுக்கவில்லை|அழுக்கு|நாற்றம்)/u,
      /(ಕಸ|ಕಸದ\s*ತೊಟ್ಟಿ|ತ್ಯಾಜ್ಯ|ಕಸ\s*ತೆಗೆದಿಲ್ಲ)/u,
      /(कचरा|कूड़ा|कूड़ेदान|कचरे\s*का\s*ढेर|सफाई|कचरा\s*नहीं\s*उठाया)/u,
    ],
    problemTypes: [
      {
        type: 'Waste not collected',
        patterns: [
          /\b(not\s+collected|waste\s+not\s+collected|garbage\s+not\s+collected|uncollected|clean\s+panla)\b/i,
          /(எடுக்கவில்லை|அள்ளவில்லை|சுத்தம்\s*செய்யவில்லை)/u,
          /(ತೆಗೆದಿಲ್ಲ|ಕ್ಲೀನ್\s*ಮಾಡಿಲ್ಲ)/u,
          /(नहीं\s*उठाया|सफाई\s*नहीं\s*हुई)/u,
        ],
        title: 'Garbage not collected',
      },
      {
        type: 'Overflowing bin',
        patterns: [
          /\b(overflowing\s*(?:bin|dustbin|waste|garbage|trash|dump)|(?:bin|dustbin|waste|garbage)\s*overflowing?|dustbin\s+full|bin\s+overflow)\b/i,
          /(நிறைந்து\s*வழிகிறது|தொட்டி\s*நிறைந்து)/u,
          /(ತುಂಬಿ\s*ಹರಿಯುತ್ತಿದೆ|ತೊಟ್ಟಿ\s*ತುಂಬಿದೆ)/u,
          /(कचरा\s*पेटी\s*भरी|कूड़ा\s*फैल\s*रहा)/u,
        ],
        title: 'Overflowing garbage bin',
      },
      {
        type: 'Garbage accumulation',
        patterns: [
          /\b(accumulation|garbage\s+dump|waste\s+pile|heap\s+of\s+garbage)\b/i,
          /(குப்பைக்\s*குவியல்|குப்பை\s*தேக்கம்)/u,
          /(ಕಸದ\s*ರಾಶಿ)/u,
          /(कचरे\s*का\s*अंबार|कूड़े\s*का\s*ढेर)/u,
        ],
        title: 'Garbage accumulation issue',
      },
    ],
    defaultTitle: 'Garbage accumulation issue',
    defaultProblemType: 'Garbage accumulation',
  },

  WATER: {
    id: CATEGORIES.WATER.id, // 'water'
    name: CATEGORIES.WATER.name,
    keywords: [
      /\b(water|drinking\s*water|tap\s*water|pipeline|pipe|leakage|water\s*supply|water\s*leak)\b/i,
      /(தண்ணீர்|குடிநீர்|தண்ணி|குழாய்|குடிநீர்\s*பிரச்சனை)/u,
      /(ನೀರು|ಕುಡಿಯುವ\s*ನೀರು|ಪೈಪ್|ನೀರಿನ\s*ಸமಸ್ಯೆ)/u,
      /(पानी|जल|पेयजल|पाइप|पानी\s*की\s*समस्या|पानी\s*की\s*आपूर्ति)/u,
    ],
    problemTypes: [
      {
        type: 'Pipe burst',
        patterns: [
          /\b(pipe\s+burst|pipeline\s+burst|burst\s+pipe|broken\s+pipe|pipe\s+broken|broken\s+pipeline|pipeline\s+broken|broken\s+municipal\s+pipe)\b/i,
          /(குழாய்\s*உடைப்பு|பைப்\s*உடைப்பு)/u,
          /(ಪೈಪ್\s*ಒಡೆದಿದೆ)/u,
          /(पाइप\s*फटा|पाइपलाइन\s*टूटी)/u,
        ],
        title: 'Water pipe burst',
      },
      {
        type: 'Water leakage',
        patterns: [
          /\b(water\s+leakage|leakage|water\s+leak|leaking\s+pipe|water\s+overflowing|overflowing\s+pipe)\b/i,
          /(தண்ணீர்\s*கசிவு|நீர்\s*கசிவு|ஒழுகுது)/u,
          /(ನೀರಿನ\s*ಸೋರಿಕೆ|ಸೋರಿಕೆ)/u,
          /(पानी\s*का\s*रिसाव|लीकेज)/u,
        ],
        title: 'Water leakage issue',
      },
      {
        type: 'Water supply disruption',
        patterns: [
          /\b(water\s+supply|no\s+water|water\s+disruption|interruption|supply\s+problem|supply\s+disruption)\b/i,
          /(தண்ணீர்\s*வரவில்லை|தண்ணி\s*வரல|நீர்\s*வழங்கல்)/u,
          /(ನೀರು\s*ಬರುತ್ತಿಲ್ಲ|ನೀರು\s*ಬರ್ತಿಲ್ಲ)/u,
          /(पानी\s*नहीं\s*आ\s*रहा|पानी\s*की\s*आपूर्ति\s*बाधित)/u,
        ],
        title: 'Water supply interruption',
      },
    ],
    defaultTitle: 'Water supply issue',
    defaultProblemType: 'Water supply disruption',
  },

  DRAINAGE: {
    id: CATEGORIES.DRAINAGE.id, // 'drainage'
    name: CATEGORIES.DRAINAGE.name,
    keywords: [
      /\b(drain|drainage|sewage|sewer|gutter|manhole|clogged\s*drain)\b/i,
      /(கழிவுநீர்|சாக்கடை|வடிகால்|சாக்கடை\s*அடைப்பு)/u,
      /(ಚರಂಡಿ|ಒಳಚರಂಡಿ|ಕೊಳೆನೀರು)/u,
      /(नाली|सीवर|सीवेज|गंदा\s*पानी|नाली\s*जाम)/u,
    ],
    problemTypes: [
      {
        type: 'Blocked drain',
        patterns: [
          /\b(blocked\s+drain|drain\s+blocked|clogged\s+drain|drain\s+blockage|choked\s+drain)\b/i,
          /(சாக்கடை\s*அடைப்பு|வடிகால்\s*அடைப்பு|அடைப்பு)/u,
          /(ಚರಂಡಿ\s*ಕಟ್ಟಿಕೊಂಡಿದೆ|ಕಟ್ಟಿಕೊಂಡಿದೆ)/u,
          /(नाली\s*जाम|सीवर\s*जाम)/u,
        ],
        title: 'Drain blockage',
      },
      {
        type: 'Drain overflow',
        patterns: [
          /\b(drain\s+overflow|drainage\s+overflow|overflowing\s+drain|overflow)\b/i,
          /(சாக்கடை\s*வழிந்து|வடிகால்\s*வழிந்து|வழிந்து\s*ஓடுகிறது)/u,
          /(ಚರಂಡಿ\s*ತುಂಬಿ\s*ಹರಿಯುತ್ತಿದೆ|ಹರಿಯುತ್ತಿದೆ)/u,
          /(नाली\s*का\s*पानी\s*सड़क\s*पर|उफान)/u,
        ],
        title: 'Drain overflow issue',
      },
      {
        type: 'Sewage issue',
        patterns: [
          /\b(sewage|sewer\s+leak|open\s+manhole)\b/i,
          /(கழிவுநீர்\s*தேக்கம்|கழிவுநீர்)/u,
          /(ಕೊಳೆನೀರು)/u,
          /(सीवेज\s*की\s*समस्या|खुला\s*मैनहोल)/u,
        ],
        title: 'Sewage issue',
      },
    ],
    defaultTitle: 'Drainage / sewage issue',
    defaultProblemType: 'Blocked drain',
  },

  STREETLIGHTS: {
    id: CATEGORIES.STREETLIGHTS.id, // 'streetlights'
    name: CATEGORIES.STREETLIGHTS.name,
    keywords: [
      /\b(street\s*lights?|lamp\s*posts?|electric\s*poles?|street\s*lamps?)\b/i,
      /(தெருவிளக்கு|விளக்கு|மின்கம்பம்|லைட்)/u,
      /(ಬೀದಿ\s*ದೀಪ|ವಿದ್ಯುತ್\s*ಕಂಬ|ಲೈಟ್)/u,
      /(स्ट्रीट\s*लाइट|सड़क\s*की\s*बत्ती|बिजली\s*का\s*खंभा)/u,
    ],
    problemTypes: [
      {
        type: 'Light not working',
        patterns: [
          /\b(not\s+working|light\s+off|lights\s+off|streetlights?\s+off|work\s+aagala|eriyala)\b/i,
          /\b(?:street\s*)?lights?\s+(?:is|are|has\s+been|have\s+been|was|were)?\s*(?:off|not\s+working|broken|down|out|flickering|failing)\b/i,
          /\b(?:no\s+street\s*lights?|lights?\s+not\s+(?:working|glowing|on)|stopped\s+working)\b/i,
          /\bdark(?:ness)?(?:\s+(?:on|in|at)?\s*(?:the|our)?\s*(?:street|road|area))?\b/i,
          /(வேலை\s*செய்யவில்லை|எரியவில்லை|லைட்\s*போடல)/u,
          /(ಉರಿಯುತ್ತಿಲ್ಲ|ಕೆಲಸ\s*ಮಾಡುತ್ತಿಲ್ಲ)/u,
          /(काम\s*नहीं\s*कर\s*रही|खराब\s*है|बंद\s*है)/u,
        ],
        title: 'Street light not working',
      },
      {
        type: 'Damaged pole',
        patterns: [
          /\b(damaged\s+pole|pole\s+broken|broken\s+pole|bent\s+pole)\b/i,
          /(மின்கம்பம்\s*சேதம்|கம்பம்\s*உடைந்தது)/u,
          /(ವಿದ್ಯುತ್\s*ಕಂಬ\s*ಮುರಿದಿದೆ)/u,
          /(खंभा\s*टूटा\s*हुआ|झुका\s*हुआ\s*खंभा)/u,
        ],
        title: 'Damaged streetlight pole',
      },
      {
        type: 'Electrical issue',
        patterns: [
          /\b(wire\s+hanging|hanging\s+wire|spark|short\s+circuit|electrical\s+hazard)\b/i,
          /(மின்சார\s*கம்பி|கம்பி\s*தொங்குது|மின்\s*கசிவு)/u,
          /(ವಿದ್ಯುತ್\s*ತಂತಿ\s*ನೇತಾடುತ್ತಿದೆ)/u,
          /(तार\s*लटक\s*रही|बिजली\s*का\s*खतरा)/u,
        ],
        title: 'Electrical hazard on street',
      },
    ],
    defaultTitle: 'Street light not working',
    defaultProblemType: 'Light not working',
  },

  INFRASTRUCTURE: {
    id: CATEGORIES.INFRASTRUCTURE.id, // 'infrastructure'
    name: CATEGORIES.INFRASTRUCTURE.name,
    keywords: [
      /\b(bridge|flyover|culvert|public\s+building|infrastructure|bus\s+shelter)\b/i,
      /(பாலம்|மேம்பாலம்|சிறுபாலம்|பொதுக்\s*கட்டிடம்|கட்டிடம்|நிழற்குடை)/u,
      /(ಸೇತುವೆ|ಕಟ್ಟಡ|ಸಾರ್ವಜನಿಕ\s*ಮೂಲಸೌಕರ್ಯ)/u,
      /(पुल|फ्लाईओवर|इमारत|सार्वजनिक\s*ढांचा)/u,
    ],
    problemTypes: [
      {
        type: 'Bridge issue',
        patterns: [
          /\b(bridge|flyover|culvert)\b/i,
          /(பாலம்|மேம்பாலம்|சிறுபாலம்)/u,
          /(ಸೇತುವೆ)/u,
          /(पुल|फ्लाईओवर)/u,
        ],
        title: 'Bridge / flyover structure issue',
      },
      {
        type: 'Public building damage',
        patterns: [
          /\b(building|public\s+building|community\s+hall)\b/i,
          /(கட்டிடம்|பொதுக்\s*கட்டிடம்)/u,
          /(ಕಟ್ಟಡ)/u,
          /(इमारत)/u,
        ],
        title: 'Public building damage issue',
      },
      {
        type: 'Damaged structure',
        patterns: [
          /\b(structure|damaged\s+structure|compound\s+wall)\b/i,
          /(சுவர்\s*இடிந்து|கட்டமைப்பு)/u,
          /(ರಚನೆ)/u,
          /(ढांचा|दीवार)/u,
        ],
        title: 'Public infrastructure damage',
      },
    ],
    defaultTitle: 'Public infrastructure damage',
    defaultProblemType: 'Damaged structure',
  },
};

// ============================================================================
// DISTRICT ALIASES & MULTILINGUAL MATCHING
// ============================================================================

export const DISTRICT_NAME_MAP = {
  Salem: [
    /\b(salem)\b/i,
    /(சேலம்)/u,
    /(सलेम)/u,
    /(ಸೇಲಂ)/u,
  ],
  Coimbatore: [
    /\b(coimbatore|kovai)\b/i,
    /(கோயம்புத்தூர்|கோவை)/u,
    /(कोयंबटूर)/u,
    /(ಕೊಯಮತ್ತೂರು)/u,
  ],
  Erode: [
    /\b(erode)\b/i,
    /(ஈரோடு)/u,
    /(इरोड)/u,
    /(ಈರೋಡ್)/u,
  ],
  Namakkal: [
    /\b(namakkal)\b/i,
    /(நாமக்கல்)/u,
    /(नमक्कल)/u,
    /(ನಾಮಕ್ಕಲ್)/u,
  ],
  Chennai: [
    /\b(chennai|madras)\b/i,
    /(சென்னை)/u,
    /(चेन्नई)/u,
    /(ಚೆನ್ನೈ)/u,
  ],
  Madurai: [
    /\b(madurai)\b/i,
    /(மதுரை)/u,
    /(मदुरै)/u,
    /(ಮಧುರೈ)/u,
  ],
  Tiruchirappalli: [
    /\b(tiruchirappalli|trichy)\b/i,
    /(திருச்சிராப்பள்ளி|திருச்சி)/u,
    /(तिरुचिरापल्ली)/u,
    /(ತಿರುಚಿರಾಪಳ್ಳಿ)/u,
  ],
};

// ============================================================================
// VILLAGE MULTILINGUAL ALIASES FOR TAMIL NADU MASTER DATA
// ============================================================================

export const VILLAGE_ALIAS_MAP = {
  Attur: [/\b(attur|aattur|aathur|athur)\b/i, /(ஆத்தூர்)/u, /(आत्तूर|आथुर)/u],
  Omalur: [/\b(omalur|omaloor|oomalur)\b/i, /(ஓமலூர்)/u],
  Mettur: [/\b(mettur|mettoor)\b/i, /(மேட்டூர்)/u],
  Sankari: [/\b(sankari|sangagiri|shankari)\b/i, /(சங்ககிரி)/u],
  Edappadi: [/\b(edappadi|idappadi|edapadi)\b/i, /(எடப்பாடி)/u],
  Yercaud: [/\b(yercaud|yerkaud|yercad)\b/i, /(ஏற்காடு)/u],
  Hasthampatti: [/\b(hasthampatti)\b/i, /(அஸ்தம்பட்டி)/u],
  Ammapet: [/\b(ammapet)\b/i, /(அம்மாபேட்டை)/u],
  Suramangalam: [/\b(suramangalam)\b/i, /(சூரமங்கலம்)/u],
  Alagapuram: [/\b(alagapuram)\b/i, /(அழகபுரம்)/u],
  Kannankurichi: [/\b(kannankurichi)\b/i, /(கண்ணங்குறிச்சி)/u],
  Kondalampatti: [/\b(kondalampatti)\b/i, /(கொண்டலாம்பட்டி)/u],
  Fairlands: [/\b(fairlands)\b/i, /(ஃபேர்லான்ட்ஸ்)/u],
  Meyyanur: [/\b(meyyanur)\b/i, /(மெய்யனூர்)/u],
  Gorimedu: [/\b(gorimedu)\b/i, /(கோரிமேடு)/u],
  Pollachi: [/\b(pollachi|polachi)\b/i, /(பொள்ளாச்சி)/u],
  Mettupalayam: [/\b(mettupalayam)\b/i, /(மேட்டுப்பாளையம்)/u],
  Perundurai: [/\b(perundurai|perundhurai)\b/i, /(பெருந்துறை)/u],
  Bhavani: [/\b(bhavani|bavani)\b/i, /(பவானி)/u],
  Rasipuram: [/\b(rasipuram)\b/i, /(ராசிபுரம்)/u],
  Tiruchengode: [/\b(tiruchengode|thiruchengode)\b/i, /(திருச்செங்கோடு)/u],
  Mylapore: [/\b(mylapore)\b/i, /(மயிலாப்பூர்)/u],
  Adyar: [/\b(adyar)\b/i, /(அடையாறு)/u],
  Velachery: [/\b(velachery)\b/i, /(வேளச்சேரி)/u],
  Srirangam: [/\b(srirangam)\b/i, /(ஸ்ரீரங்கம்)/u],
  'Anna Nagar': [/\b(anna\s*nagar)\b/i, /(அண்ணா\s*நகர்)/u],
  'K.K. Nagar': [/\b(k\.?k\.?\s*nagar)\b/i, /(கே\.?கே\.?\s*நகர்)/u],
  Gandhipuram: [/\b(gandhipuram)\b/i, /(காந்திபுரம்)/u],
  'RS Puram': [/\b(rs\s*puram|r\.s\.\s*puram)\b/i, /(ஆர்\.?எஸ்\.?\s*புரம்)/u],
  Peelamedu: [/\b(peelamedu)\b/i, /(பீளமேடு)/u],
  Simmakkal: [/\b(simmakkal)\b/i, /(சிம்மக்கல்)/u],
};

// ============================================================================
// LANDMARK PATTERNS (Explicit Civic Reference Words & Spatial Adpositions)
// ============================================================================

const LANDMARK_PREFIX_REGEX =
  /\b(?:near|behind|beside|in front of|opposite to?|close to)\s+(?:the\s+)?([a-zA-Z0-9\u0B80-\u0BFF\u0C80-\u0CFF\u0900-\u097F\s]{2,30}?)(?=[,\.\n]|\b(?:is|are|was|were|has|have|having|irukku|aagala|romba|very|badly|road|broken|damage|damaged|pothole)\b|$)/i;

const LANDMARK_SUFFIX_REGEX =
  /([a-zA-Z0-9\u0B80-\u0BFF\u0C80-\u0CFF\u0900-\u097F\s]{2,30}?)\s+(?:pakkathula|pakkam|arugil|kitta|ethirle|ethiril|opposite|ke paas|ke saamne|hattira|edurugade|அருகே|பக்கத்தில்|எதிரில்)\b/iu;

const CIVIC_STANDALONE_LANDMARKS = [
  /\b(bus\s*stand|bus\s*stop|railway\s*station|main\s*road|market\s*area|vegetable\s*market|bazaar)\b/i,
  /\b(temple|kovil|mandir|devasthana|church|mosque|hospital|school|college)\b/i,
  /(பேருந்து\s*நிலையம்|கோவில்|பள்ளி|மருத்துவமனை|சந்தை)/u,
  /(ದೇವಸ್ಥಾನ|ಶಾಲೆ|ಆಸ್ಪತ್ರೆ|ಮಾರುಕಟ್ಟೆ)/u,
  /(मंदिर|स्कूल|अस्पताल|बाजार)/u,
];

// Words that are purely generic street/area terms and must NEVER be extracted as landmarks
const GENERIC_STREET_WORDS = [
  'our street',
  'the street',
  'street',
  'road',
  'the road',
  'our road',
  'area',
  'our area',
  'locality',
  'our locality',
  'தெருவுல',
  'எங்க தெருவுல',
  'தெரு',
  'எங்க தெரு',
  'நம்ம street',
  'நம் தெரு',
  'हमारे area',
  'गली',
  'हमारी गली',
  'बस्ती',
];

/**
 * Extracts category and problem type from transcript text.
 * @param {string} text - Normalized transcript text
 * @returns {Object} { category, problemType, title, confidenceCategory, confidenceProblemType }
 */
export function extractCategoryAndProblem(text) {
  if (!text || !text.trim()) {
    return {
      category: CATEGORIES.OTHER.id,
      problemType: null,
      title: '',
      confidenceCategory: 0,
      confidenceProblemType: 0,
    };
  }

  const cleanText = text.trim();

  // Score each category by keyword match presence + problem type match boost
  const categoryScores = [];

  for (const [key, def] of Object.entries(CATEGORY_DEFINITIONS)) {
    let score = 0;
    let matchedKeywords = 0;

    for (const kwRegex of def.keywords) {
      if (kwRegex.test(cleanText)) {
        score += 2;
        matchedKeywords++;
      }
    }

    // Check specific problem type patterns
    let matchedProblemType = null;
    let generatedTitle = def.defaultTitle;

    for (const pt of def.problemTypes) {
      let ptMatched = false;
      for (const pattern of pt.patterns) {
        if (pattern.test(cleanText)) {
          ptMatched = true;
          break;
        }
      }
      if (ptMatched) {
        matchedProblemType = pt.type;
        generatedTitle = pt.title;
        score += 4; // Substantial boost when specific problem type pattern matches
        break;
      }
    }

    if (score > 0) {
      categoryScores.push({
        id: def.id,
        def,
        score,
        matchedKeywords,
        matchedProblemType,
        generatedTitle,
      });
    }
  }

  // Sort by highest score descending
  categoryScores.sort((a, b) => b.score - a.score);

  if (categoryScores.length === 0 || categoryScores[0].score < 2) {
    return {
      category: null,
      problemType: null,
      title: 'Civic grievance draft',
      confidenceCategory: 0,
      confidenceProblemType: 0,
    };
  }

  const matched = categoryScores[0];
  const def = matched.def;
  // Requirement 1.C & 1.D: Do not invent problem types. If meaning is clear, use matched problem type; otherwise leave unset.
  const problemType = matched.matchedProblemType || null;
  const title = matched.generatedTitle || def.defaultTitle;

  const confidenceCategory = matched.score >= 4 ? 0.95 : 0.80;
  const confidenceProblemType = matched.matchedProblemType ? 0.90 : 0;

  return {
    category: def.id,
    problemType,
    title,
    confidenceCategory,
    confidenceProblemType,
  };
}

/**
 * Matches problem type for a specific category from citizen text without guessing.
 * @param {string} categoryId - Category ID (e.g. 'streetlights', 'roads')
 * @param {string} text - Citizen transcript or description
 * @returns {string|null} Matched problem type string or null
 */
export function matchProblemTypeForCategory(categoryId, text) {
  if (!categoryId || !text || typeof text !== 'string') return null;
  const clean = text.trim();
  if (!clean) return null;
  const categoryKey = Object.keys(CATEGORY_DEFINITIONS).find(
    (k) => CATEGORY_DEFINITIONS[k].id === categoryId
  );
  if (!categoryKey) return null;
  const def = CATEGORY_DEFINITIONS[categoryKey];
  for (const pt of def.problemTypes) {
    for (const pattern of pt.patterns) {
      if (pattern.test(clean)) {
        return pt.type;
      }
    }
  }
  return null;
}

/**
 * Normalizes location candidate token for transliteration comparison (Tamil / Indian English).
 * Handles 'th' <-> 't', 'aa' <-> 'a', 'oo' <-> 'u', 'ee' <-> 'i', and collapses repeated consonants.
 * @param {string} str
 * @returns {string}
 */
export function normalizeLocationToken(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF]/gi, '')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/aa/g, 'a')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/sh/g, 's')
    .replace(/zh/g, 'l')
    .replace(/(.)\1+/g, '$1') // collapse repeated characters: attur -> atur, aathur -> atur
    .trim();
}

/**
 * Computes Levenshtein distance between two strings.
 */
function levenshteinDistance(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

const VILLAGE_STOP_WORDS = new Set([
  'suniye', 'raat', 'aur', 'district', 'village', 'problem', 'house', 'road', 'street',
  'water', 'drain', 'garbage', 'waste', 'light', 'lights', 'near', 'from', 'area',
  'town', 'nagar', 'issue', 'complaint', 'facing', 'what', 'where', 'when', 'hello',
  'namaste', 'vanakkam', 'hai', 'hain', 'mein', 'mera', 'meri', 'kripya', 'please',
  'salem', 'coimbatore', 'erode', 'namakkal', 'chennai', 'madurai', 'tiruchirappalli',
  'districts', 'peyar', 'name', 'named', 'living', 'resident', 'here', 'there',
  'this', 'that', 'with', 'have', 'having', 'done', 'some', 'please'
]);

/**
 * Extracts explicitly mentioned District from transcript using DISTRICT_NAME_MAP.
 * Returns { district: string | null, confidence: number }
 * @param {string} text - Transcript text
 * @returns {Object} { district: string | null, confidence: number }
 */
export function extractDistrict(text) {
  if (!text || !text.trim()) return { district: null, confidence: 0, matched: false };
  const clean = text.trim();

  for (const [distName, patterns] of Object.entries(DISTRICT_NAME_MAP)) {
    for (const pat of patterns) {
      if (pat.test(clean)) {
        return {
          district: distName,
          confidence: 0.95,
          matched: true,
        };
      }
    }
  }

  return { district: null, confidence: 0, matched: false };
}

/**
 * Extracts explicitly mentioned Village/Locality from transcript using master data.
 * Supports exact names, transliterations, suffix cues, prefix cues, and district hierarchy checks.
 * @param {string} text - Transcript text
 * @param {string | null} [associatedDistrict=null] - District if already extracted
 * @returns {Object} { village: string | null, detectedDistrict: string | null, confidence: number, isAmbiguous?: boolean, isMismatch?: boolean, matched: boolean }
 */
export function extractVillage(text, associatedDistrict = null) {
  if (!text || !text.trim()) {
    return { village: null, detectedDistrict: null, confidence: 0, matched: false, isAmbiguous: false, isMismatch: false };
  }

  const cleanText = text.trim();

  // 1. Extract candidates via Suffix and Prefix cues
  const candidates = [];

  // Suffix cues: "<Candidate> village" / "<Candidate> town" / "<Candidate> gramam" / "<Candidate> ooru"
  const suffixCueRegex = /([a-zA-Z\u0B80-\u0BFF]+)\s+(?:village|town|gramam|ooru?|area|locality|nagar|பகுதி|ஊர்|கிராமம்)\b/giu;
  let match;
  while ((match = suffixCueRegex.exec(cleanText)) !== null) {
    if (match[1]) candidates.push({ raw: match[1].trim(), source: 'suffix_cue' });
  }

  // Prefix cues: "village <Candidate>" / "village peyar <Candidate>" / "கிராமம் <Candidate>"
  const prefixCueRegex = /\b(?:village|town|gramam|oor|area|locality|in|at)\s*(?:பெயர்|is|named|name\s+is)?\s*([a-zA-Z\u0B80-\u0BFF]+)/giu;
  while ((match = prefixCueRegex.exec(cleanText)) !== null) {
    if (match[1]) candidates.push({ raw: match[1].trim(), source: 'prefix_cue' });
  }

  // Also split cleanText into alphanumeric tokens (excluding known stop words)
  const tokens = cleanText.split(/[\s,\.\?!;:"'()]+/);
  for (const t of tokens) {
    const cleanedToken = t.trim();
    if (cleanedToken.length >= 3 && !VILLAGE_STOP_WORDS.has(cleanedToken.toLowerCase())) {
      candidates.push({ raw: cleanedToken, source: 'word_token' });
    }
  }

  // Helper to test if a candidate matches an official village
  const testCandidateMatch = (candRaw, officialVillageName) => {
    const candNorm = normalizeLocationToken(candRaw);
    const officialNorm = normalizeLocationToken(officialVillageName);

    // Exact name match
    if (candRaw.toLowerCase() === officialVillageName.toLowerCase()) {
      return { match: true, confidence: 0.95 };
    }

    // Alias map match
    const aliases = VILLAGE_ALIAS_MAP[officialVillageName];
    if (aliases && aliases.some((pattern) => pattern.test(candRaw))) {
      return { match: true, confidence: 0.95 };
    }

    // Transliteration match
    if (candNorm && candNorm === officialNorm) {
      return { match: true, confidence: 0.90 };
    }

    // Levenshtein distance <= 1 for tokens of length >= 5
    if (candNorm.length >= 5 && officialNorm.length >= 5) {
      const dist = levenshteinDistance(candNorm, officialNorm);
      if (dist <= 1) {
        return { match: true, confidence: 0.85 };
      }
    }

    return { match: false, confidence: 0 };
  };

  // Helper: check if candidate matches any village in a specific district
  const matchInDistrict = (districtName) => {
    const distData = DISTRICT_MASTER_DATA[districtName];
    if (!distData) return null;

    const matchedVillages = [];

    // Direct whole-text check for official village names and aliases (multi-word support)
    for (const v of distData.villages) {
      const vNameEscaped = v.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const vNameRegex = new RegExp(`\\b${vNameEscaped}\\b`, 'i');
      if (vNameRegex.test(cleanText)) {
        matchedVillages.push({
          village: v.name,
          confidence: 0.95,
          candidate: v.name,
        });
        continue;
      }

      const aliases = VILLAGE_ALIAS_MAP[v.name];
      if (aliases && aliases.some((pattern) => pattern.test(cleanText))) {
        matchedVillages.push({
          village: v.name,
          confidence: 0.95,
          candidate: v.name,
        });
        continue;
      }
    }

    // Token-level matching if no whole-text matches
    if (matchedVillages.length === 0) {
      for (const cand of candidates) {
        if (VILLAGE_STOP_WORDS.has(cand.raw.toLowerCase())) continue;

        for (const v of distData.villages) {
          if (v.name.length < 4 && cand.raw.toLowerCase() !== v.name.toLowerCase()) continue;

          const res = testCandidateMatch(cand.raw, v.name);
          if (res.match) {
            matchedVillages.push({
              village: v.name,
              confidence: cand.source.includes('cue') ? Math.max(res.confidence, 0.92) : res.confidence,
              candidate: cand.raw,
            });
          }
        }
      }
    }

    if (matchedVillages.length === 0) return null;

    // Deduplicate by village name
    const uniqueMatches = Array.from(new Set(matchedVillages.map((m) => m.village))).map(
      (vName) => matchedVillages.find((m) => m.village === vName)
    );

    if (uniqueMatches.length === 1) {
      return {
        village: uniqueMatches[0].village,
        detectedDistrict: districtName,
        confidence: uniqueMatches[0].confidence,
        isAmbiguous: false,
        isMismatch: false,
        matched: true,
      };
    }

    // Multiple distinct villages matched: ambiguous!
    return {
      village: null,
      detectedDistrict: districtName,
      confidence: 0.40,
      isAmbiguous: true,
      isMismatch: false,
      matched: false,
      candidateVillages: uniqueMatches.map((m) => m.village),
    };
  };

  // CASE 1: associatedDistrict is provided (Selected District)
  if (associatedDistrict && DISTRICT_MASTER_DATA[associatedDistrict]) {
    const distResult = matchInDistrict(associatedDistrict);
    if (distResult) {
      return distResult;
    }

    // Check if the candidate belongs to another district (Mismatch Guard)
    for (const [otherDist, data] of Object.entries(DISTRICT_MASTER_DATA)) {
      if (otherDist.toLowerCase() === associatedDistrict.toLowerCase()) continue;

      for (const v of data.villages) {
        const vNameEscaped = v.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const vNameRegex = new RegExp(`\\b${vNameEscaped}\\b`, 'i');
        const aliases = VILLAGE_ALIAS_MAP[v.name];
        if (vNameRegex.test(cleanText) || (aliases && aliases.some((pattern) => pattern.test(cleanText)))) {
          return {
            village: null,
            detectedDistrict: associatedDistrict,
            confidence: 0,
            isMismatch: true,
            isAmbiguous: false,
            otherDistrict: otherDist,
            matched: false,
          };
        }
      }

      for (const cand of candidates) {
        if (VILLAGE_STOP_WORDS.has(cand.raw.toLowerCase())) continue;
        for (const v of data.villages) {
          const res = testCandidateMatch(cand.raw, v.name);
          if (res.match) {
            return {
              village: null,
              detectedDistrict: associatedDistrict,
              confidence: 0,
              isMismatch: true,
              isAmbiguous: false,
              otherDistrict: otherDist,
              matched: false,
            };
          }
        }
      }
    }

    return { village: null, detectedDistrict: associatedDistrict, confidence: 0, matched: false, isMismatch: false, isAmbiguous: false };
  }

  // CASE 2: No district specified yet — search across all districts
  const allDistrictMatches = [];
  for (const distName of Object.keys(DISTRICT_MASTER_DATA)) {
    const res = matchInDistrict(distName);
    if (res && res.village) {
      allDistrictMatches.push(res);
    }
  }

  if (allDistrictMatches.length === 1) {
    return allDistrictMatches[0];
  }

  if (allDistrictMatches.length > 1) {
    // Check if they all point to the same village name
    const uniqueVillages = Array.from(new Set(allDistrictMatches.map((m) => m.village)));
    if (uniqueVillages.length === 1) {
      return allDistrictMatches[0];
    }
    return {
      village: null,
      detectedDistrict: null,
      confidence: 0.40,
      isAmbiguous: true,
      candidateVillages: uniqueVillages,
    };
  }

  return { village: null, detectedDistrict: null, confidence: 0 };
}

/**
 * Extracts explicitly mentioned Landmark / Area from transcript text.
 * Strictly avoids generic words like "our street" or "தெருவுல".
 * Does NOT generate GPS coordinates.
 * @param {string} text - Transcript text
 * @returns {Object} { landmark: string | null, confidence: number }
 */
export function extractLandmark(text) {
  if (!text || !text.trim()) return { landmark: null, confidence: 0 };

  const clean = text.trim();

  // Helper: check if candidate phrase is only generic street/area terms without civic landmark
  const isGenericCandidate = (candidate, target) => {
    const candNorm = candidate.toLowerCase().trim();
    const targetNorm = target.toLowerCase().trim();
    const hasCivic = CIVIC_STANDALONE_LANDMARKS.some((re) => re.test(candidate) || re.test(target));
    if (hasCivic) return false;

    return GENERIC_STREET_WORDS.some(
      (w) =>
        candNorm === w ||
        candNorm === `our ${w}` ||
        candNorm === `near ${w}` ||
        targetNorm === w ||
        targetNorm === `our ${w}` ||
        targetNorm.endsWith(w)
    );
  };

  // 1. Suffix match: e.g. "bus stop pakkathula", "Attur அருகே", "kovil arugil", "school opposite"
  const suffixMatch = clean.match(LANDMARK_SUFFIX_REGEX);
  if (suffixMatch && suffixMatch[0]) {
    const candidate = suffixMatch[0].trim();
    const candidateTarget = suffixMatch[1] ? suffixMatch[1].trim() : '';
    if (!isGenericCandidate(candidate, candidateTarget) && candidate.length >= 4) {
      return {
        landmark: candidate,
        confidence: 0.85,
      };
    }
  }

  // 2. Prefix match: e.g. "near bus stand", "opposite temple", "near railway station"
  const prefixMatch = clean.match(LANDMARK_PREFIX_REGEX);
  if (prefixMatch && prefixMatch[0]) {
    const candidate = prefixMatch[0].trim();
    const targetObj = prefixMatch[1] ? prefixMatch[1].trim() : '';
    if (!isGenericCandidate(candidate, targetObj) && candidate.length >= 4) {
      return {
        landmark: candidate,
        confidence: 0.85,
      };
    }
  }

  // 3. Standalone civic landmarks: "main road", "market area", "bus stand", etc.
  for (const regex of CIVIC_STANDALONE_LANDMARKS) {
    const match = clean.match(regex);
    if (match && match[0]) {
      const candidate = match[0].trim();
      return {
        landmark: candidate,
        confidence: 0.80,
      };
    }
  }

  return { landmark: null, confidence: 0 };
}

/**
 * Feature 6 Core Service: Extracts structured complaint fields from a speech transcript.
 *
 * @param {Object} params
 * @param {string} [params.transcript=''] - Original voice transcript
 * @param {string} [params.normalizedTranscript=''] - Feature 5 normalized transcript
 * @param {string} [params.language='en'] - Citizen selected / detected language
 * @returns {Object} Normalized complaint draft extraction object
 */
export function extractComplaintFields(params = {}, maybeLanguage = 'en') {
  const safeParams =
    typeof params === 'string'
      ? { transcript: params, language: maybeLanguage }
      : (params && typeof params === 'object' ? params : {});
  const transcript =
    typeof safeParams.transcript === 'string'
      ? safeParams.transcript
      : safeParams.transcript != null
      ? String(safeParams.transcript)
      : '';
  const normalizedTranscript =
    typeof safeParams.normalizedTranscript === 'string'
      ? safeParams.normalizedTranscript
      : '';
  const language =
    typeof safeParams.language === 'string' ? safeParams.language : (maybeLanguage || 'en');

  // Use normalizedTranscript if available, fallback to transcript
  const rawText = transcript || '';
  const textToAnalyze = (normalizedTranscript || transcript || '').trim();

  if (!textToAnalyze) {
    return {
      success: true,
      title: '',
      description: rawText,
      category: CATEGORIES.OTHER.id,
      problemType: null,
      district: null,
      village: null,
      landmark: null,
      confidence: {
        title: 0,
        category: 0,
        problemType: 0,
        district: 0,
        village: 0,
        landmark: 0,
      },
      extractedFields: [],
      missingFields: ['title', 'description', 'category', 'district', 'village', 'landmark'],
    };
  }

  // 1. Category & Problem Type extraction
  const catResult = extractCategoryAndProblem(textToAnalyze);

  // 2. District extraction
  const distResult = extractDistrict(textToAnalyze);

  // 3. Village extraction (informed by extracted district if present)
  const villageResult = extractVillage(textToAnalyze, distResult.district);

  // If village was found with high confidence and implied a parent district, adopt it safely if district was empty
  let finalDistrict = distResult.district;
  let finalDistrictConfidence = distResult.confidence;
  if (!finalDistrict && villageResult.detectedDistrict) {
    finalDistrict = villageResult.detectedDistrict;
    finalDistrictConfidence = 0.90;
  }

  // Validate district + village combination using locationMaster
  let finalVillage = villageResult.village;
  let finalVillageConfidence = villageResult.confidence;
  if (finalDistrict && finalVillage) {
    const isValid = isValidDistrictVillage(finalDistrict, finalVillage);
    if (!isValid) {
      // Keep village as null to prevent invalid hierarchy
      finalVillage = null;
      finalVillageConfidence = 0;
    }
  }

  // 4. Landmark extraction
  const landmarkResult = extractLandmark(textToAnalyze);

  // 4b. Problem duration extraction & normalization
  const durationNormalized = normalizeDuration(textToAnalyze);
  const durationResult = durationNormalized.display || null;

  // 5. Title & Description
  // Description is always the verbatim citizen transcript (never rewritten into formal English)
  const finalDescription = rawText || textToAnalyze;
  const finalTitle = catResult.title || 'Civic grievance draft';

  // 6. Confidence scores
  const confidence = {
    title: catResult.title ? 0.90 : 0,
    category: catResult.confidenceCategory,
    problemType: catResult.confidenceProblemType,
    district: finalDistrict ? finalDistrictConfidence : 0,
    village: finalVillage ? finalVillageConfidence : 0,
    landmark: landmarkResult.landmark ? landmarkResult.confidence : 0,
    duration: durationNormalized.confidence,
  };

  // 7. Track extractedFields
  const extractedFields = [];
  if (finalTitle) extractedFields.push('title');
  if (finalDescription) extractedFields.push('description');
  if (catResult.category && catResult.category !== CATEGORIES.OTHER.id) {
    extractedFields.push('category');
  }
  if (catResult.problemType) extractedFields.push('problemType');
  if (finalDistrict) extractedFields.push('district');
  if (finalVillage) extractedFields.push('village');
  if (landmarkResult.landmark) extractedFields.push('landmark');
  if (durationResult) extractedFields.push('problemDuration');

  // 8. Track missingFields
  const missingFields = [];
  if (!finalDistrict) missingFields.push('district');
  if (!finalVillage) missingFields.push('village');
  if (!landmarkResult.landmark) missingFields.push('landmark');
  if (!catResult.category || catResult.category === CATEGORIES.OTHER.id) {
    missingFields.push('category');
  }
  if (!catResult.problemType) missingFields.push('problemType');
  if (!durationResult || durationNormalized.isAmbiguous) missingFields.push('problemDuration');

  return {
    success: true,
    title: finalTitle,
    description: finalDescription,
    category: catResult.category || CATEGORIES.OTHER.id,
    problemType: catResult.problemType,
    district: finalDistrict,
    village: finalVillage,
    landmark: landmarkResult.landmark,
    problemDuration: durationResult || null,
    durationValue: durationNormalized.value,
    durationUnit: durationNormalized.unit,
    durationDisplay: durationNormalized.display,
    durationDetails: durationNormalized,
    confidence,
    categoryConfidence: confidence.category,
    extractedFields,
    missingFields,
  };
}

// Word number dictionary
const NUMBER_WORD_MAP = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  // Tamil word numbers
  ஒரு: 1,
  ஒன்னு: 1,
  ரெண்டு: 2,
  இரண்டு: 2,
  மூன்று: 3,
  மூணு: 3,
  நான்கு: 4,
  நாலு: 4,
  ஐந்து: 5,
  அஞ்சு: 5,
  ஆறு: 6,
  ஏழு: 7,
  எட்டு: 8,
  ஒன்பது: 9,
  பத்து: 10,
  // Kannada word numbers
  ಒಂದು: 1,
  ಎರಡು: 2,
  ಮೂರು: 3,
  ನಾಲ್ಕು: 4,
  ಐದು: 5,
  ಆರು: 6,
  ಏಳು: 7,
  ಎಂಟು: 8,
  ಒಂಬತ್ತು: 9,
  ಹತ್ತು: 10,
  // Hindi word numbers
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
};

const DAY_OF_WEEK_MAP = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  ஞாயிறு: 0,
  திங்கள்: 1,
  செவ்வாய்: 2,
  புதன்: 3,
  வியாழன்: 4,
  வெள்ளி: 5,
  சனி: 6,
  ಭಾನುವಾರ: 0,
  ಸೋಮವಾರ: 1,
  ಮಂಗಳವಾರ: 2,
  ಬುಧವಾರ: 3,
  ಗುರುವಾರ: 4,
  ಶುಕ್ರವಾರ: 5,
  ಶನಿವಾರ: 6,
  रविवार: 0,
  सोमवार: 1,
  मंगलवार: 2,
  बुधवार: 3,
  गुरुवार: 4,
  शुक्रवार: 5,
  शनिवार: 6,
};

/**
 * Normalizes duration statements into structured values.
 * e.g. "Nearly from one week this problem is happening." -> { value: 7, unit: 'days', display: '7 days', raw: 'one week', isReliable: true, isAmbiguous: false }
 * "Since yesterday" -> { value: 1, unit: 'days', display: '1 day', raw: 'yesterday', isReliable: true, isAmbiguous: false }
 * "Nearly two months" -> { value: 2, unit: 'months', display: '2 months', raw: 'two months', isReliable: true, isAmbiguous: false }
 * "For three days" -> { value: 3, unit: 'days', display: '3 days', raw: 'three days', isReliable: true, isAmbiguous: false }
 * Ambiguous terms like "for a long time" -> { value: null, unit: null, display: null, isAmbiguous: true, isReliable: false }
 *
 * @param {string} text - Spoken statement or phrase
 * @returns {Object} Structured duration object
 */
export function normalizeDuration(text) {
  const result = {
    value: null,
    unit: null,
    display: null,
    raw: null,
    isReliable: false,
    isAmbiguous: false,
    confidence: 0,
  };

  if (!text || typeof text !== 'string') return result;
  const clean = text.trim();

  // 1. Ambiguous duration check (explicit citizen statements that lack quantifiable time)
  const ambiguousPatterns = [
    /\b(long\s+time|few\s+days|some\s+time|many\s+days|recently|few\s+weeks|a\s+while|long\s+back)\b/i,
    /(ரொம்ப\s*நாளா|சில\s*நாட்களாக|கொஞ்ச\s*நாளா|நீண்ட\s*நாட்களாக|சமீபத்தில்)/u,
    /(ತುಂಬಾ\s*ದಿನಗಳಿಂದ|ಕೆಲವು\s*ದಿನಗಳಿಂದ|ಇತ್ತೀಚೆಗೆ)/u,
    /(काफी\s*दिनों?\s*से|कुछ\s*दिनों?\s*से|बहुत\s*समय\s*से|हाल\s*ही\s*में)/u,
  ];
  for (const p of ambiguousPatterns) {
    if (p.test(clean)) {
      result.isAmbiguous = true;
      result.raw = clean;
      return result;
    }
  }

  // 2. "Yesterday" / "Day before yesterday"
  // "Since yesterday", "It started yesterday", "நேற்று", "ನಿನ್ನೆ", "कल"
  if (
    /\b(?:since\s+|started\s+)?yesterday\b/i.test(clean) ||
    /(?:நேற்று|நேத்து|நேத்தில\s*இருந்து)/u.test(clean) ||
    /(?:ನಿನ್ನೆ|ನಿನ್ನೆಯಿಂದ)/u.test(clean) ||
    /(?:कल\s*से|कल\s*शुरू)/u.test(clean)
  ) {
    result.value = 1;
    result.unit = 'days';
    result.display = '1 day';
    result.raw = 'yesterday';
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  if (
    /\bday\s+before\s+yesterday\b/i.test(clean) ||
    /(?:முந்தாநேற்று|முந்தாநாள்)/u.test(clean) ||
    /(?:ಮೊನ್ನೆ)/u.test(clean) ||
    /(?:परसों)/u.test(clean)
  ) {
    result.value = 2;
    result.unit = 'days';
    result.display = '2 days';
    result.raw = 'day before yesterday';
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  // 3. "From last Monday", "Since last Tuesday", etc.
  const lastDayMatch = clean.match(
    /\b(?:from|since|starting\s+from)?\s*(?:last|past)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i
  ) || clean.match(
    /(?:கடந்த|போன)\s*(ஞாயிறு|திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி)/u
  ) || clean.match(
    /(?:ಹಿಂದಿನ|ಕಳೆದ)\s*(ಭಾನುವಾರ|ಸೋಮವಾರ|ಮಂಗಳವಾರ|ಬುಧವಾರ|ಗುರುವಾರ|ಶುಕ್ರವಾರ|ಶನಿವಾರ)/u
  ) || clean.match(
    /(?:पिछले)\s*(रविवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार)/u
  );

  if (lastDayMatch && lastDayMatch[1]) {
    const dayName = lastDayMatch[1].toLowerCase();
    const targetDayIndex = DAY_OF_WEEK_MAP[dayName];
    if (targetDayIndex !== undefined) {
      // Calculate days elapsed from target day
      const todayIndex = new Date().getDay(); // 0 is Sunday
      let diff = todayIndex - targetDayIndex;
      if (diff <= 0) diff += 7; // at least 1-7 days ago
      result.value = diff;
      result.unit = 'days';
      result.display = `${diff} days`;
      result.raw = lastDayMatch[0].trim();
      result.isReliable = true;
      result.confidence = 0.90;
      return result;
    }
  }

  // 4. Quantifiable number + unit:
  // Numbers can be digits (\d+) or word numbers (one, two, etc.)
  // Units: days, weeks, months, years, hours
  // Also prefixes: "nearly", "for about", "for", "from", "since", "nearly from"
  const wordNumbersPattern = Object.keys(NUMBER_WORD_MAP).join('|');
  const quantRegex = new RegExp(
    `\\b(?:nearly|about|around|almost)?\\s*(?:from|for|since)?\\s*(\\d+|${wordNumbersPattern})\\s*(days?|weeks?|months?|years?|hours?)\\b`,
    'i'
  );
  const quantMatch = clean.match(quantRegex);

  if (quantMatch) {
    const numRaw = quantMatch[1].toLowerCase();
    const numVal = NUMBER_WORD_MAP[numRaw] !== undefined ? NUMBER_WORD_MAP[numRaw] : parseInt(numRaw, 10);
    const unitRaw = quantMatch[2].toLowerCase();

    let standardUnit = 'days';
    if (unitRaw.startsWith('week')) standardUnit = 'weeks';
    else if (unitRaw.startsWith('month')) standardUnit = 'months';
    else if (unitRaw.startsWith('year')) standardUnit = 'years';
    else if (unitRaw.startsWith('hour')) standardUnit = 'hours';

    // Normalize: e.g. "one week" -> 7 days if citizen statement asks for durationValue: 7, durationUnit: days, durationDisplay: "7 days"
    // PROBLEM 1 explicitly expects: "Nearly from one week" -> durationValue: 7, durationUnit: days, durationDisplay: "7 days"
    let finalValue = numVal;
    let finalUnit = standardUnit;
    if (standardUnit === 'weeks') {
      finalValue = numVal * 7;
      finalUnit = 'days';
    }

    result.value = finalValue;
    result.unit = finalUnit;
    result.display = `${finalValue} ${finalValue === 1 ? finalUnit.replace(/s$/, '') : finalUnit}`;
    result.raw = quantMatch[0].trim();
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  // 5. Indic expressions:
  // Tamil: "(1|ஒரு|ரெண்டு) (நாட்களாக|வாரங்களாக|மாதங்களாக)"
  const taRegex = new RegExp(
    `(\\d+|${wordNumbersPattern})\\s*(நாட்களாக|நாட்கள்|வாரங்களாக|வாரம்|மாதங்களாக|மாதம்)`,
    'u'
  );
  const taMatch = clean.match(taRegex);
  if (taMatch) {
    const numRaw = taMatch[1];
    const numVal = NUMBER_WORD_MAP[numRaw] !== undefined ? NUMBER_WORD_MAP[numRaw] : parseInt(numRaw, 10);
    const uStr = taMatch[2];
    let unit = 'days';
    let val = numVal;
    if (uStr.includes('வார')) {
      val = numVal * 7;
      unit = 'days';
    } else if (uStr.includes('மாத')) {
      unit = 'months';
    }
    result.value = val;
    result.unit = unit;
    result.display = `${val} ${val === 1 ? unit.replace(/s$/, '') : unit}`;
    result.raw = taMatch[0].trim();
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  // Kannada: "(1|ಒಂದು|ಎರಡು) (ದಿನಗಳಿಂದ|ವಾರಗಳಿಂದ|ತಿಂಗಳುಗಳಿಂದ)"
  const knRegex = new RegExp(
    `(\\d+|${wordNumbersPattern})\\s*(ದಿನಗಳಿಂದ|ದಿನದಿಂದ|ದಿನ|ವಾರಗಳಿಂದ|ವಾರದಿಂದ|ವಾರ|ತಿಂಗಳುಗಳಿಂದ|ತಿಂಗಳಿಂದ|ತಿಂಗಳು)`,
    'u'
  );
  const knMatch = clean.match(knRegex);
  if (knMatch) {
    const numRaw = knMatch[1];
    const numVal = NUMBER_WORD_MAP[numRaw] !== undefined ? NUMBER_WORD_MAP[numRaw] : parseInt(numRaw, 10);
    const uStr = knMatch[2];
    let unit = 'days';
    let val = numVal;
    if (uStr.includes('ವಾರ')) {
      val = numVal * 7;
      unit = 'days';
    } else if (uStr.includes('ತಿಂಗಳು')) {
      unit = 'months';
    }
    result.value = val;
    result.unit = unit;
    result.display = `${val} ${val === 1 ? unit.replace(/s$/, '') : unit}`;
    result.raw = knMatch[0].trim();
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  // Hindi: "(1|एक|दो) (दिनों से|हफ्तों से|महीनों से)"
  const hiRegex = new RegExp(
    `(\\d+|${wordNumbersPattern})\\s*(दिनों?\\s*से|दिन\\s*से|हफ्तों?\\s*से|हफ्ते?\\s*से|महीनों?\\s*से|महीने?\\s*से)`,
    'u'
  );
  const hiMatch = clean.match(hiRegex);
  if (hiMatch) {
    const numRaw = hiMatch[1];
    const numVal = NUMBER_WORD_MAP[numRaw] !== undefined ? NUMBER_WORD_MAP[numRaw] : parseInt(numRaw, 10);
    const uStr = hiMatch[2];
    let unit = 'days';
    let val = numVal;
    if (uStr.includes('हफ्ते') || uStr.includes('हफ्तों')) {
      val = numVal * 7;
      unit = 'days';
    } else if (uStr.includes('महीने') || uStr.includes('महीनों')) {
      unit = 'months';
    }
    result.value = val;
    result.unit = unit;
    result.display = `${val} ${val === 1 ? unit.replace(/s$/, '') : unit}`;
    result.raw = hiMatch[0].trim();
    result.isReliable = true;
    result.confidence = 0.95;
    return result;
  }

  return result;
}

/**
 * Extracts problem duration from text if mentioned.
 * Returns display string (e.g. "7 days") or null.
 * @param {string} text
 * @returns {string|null}
 */
export function extractProblemDuration(text) {
  if (!text || typeof text !== 'string') return null;
  const normalized = normalizeDuration(text);
  if (!normalized.isReliable && !normalized.display && !normalized.raw) return null;
  if (normalized.raw && /[\u0B80-\u0D7F\u0C80-\u0CFF\u0900-\u097F]/.test(normalized.raw)) {
    return normalized.raw;
  }
  return normalized.display || normalized.raw || null;
}

/**
 * Merges extracted draft into the complaint form respecting manual input priority:
 * 1. Existing manually entered values have highest priority and are NEVER overwritten.
 * 2. Voice-extracted value applies only when the form field is empty / untouched.
 * 3. Otherwise remain untouched.
 *
 * @param {Object} params
 * @param {Object} params.currentForm - Current state of citizen grievance form
 * @param {Object} params.draft - Output from extractComplaintFields
 * @param {Object} [params.initialDefaults={}] - Baseline default values (e.g. default category/district)
 * @returns {Object} Updated form fields with merged draft
 */
export function mergeDraftWithForm({ currentForm = {}, draft = {}, initialDefaults = {} } = {}) {
  const merged = { ...currentForm };

  if (!draft) return merged;

  // Title: overwrite only if currentForm title is blank
  if (!merged.title || !merged.title.trim()) {
    if (draft.title) merged.title = draft.title;
  }

  // Description: overwrite only if currentForm description is blank
  if (!merged.description || !merged.description.trim()) {
    if (draft.description) merged.description = draft.description;
  }

  // Category: respect manual selection. Overwrite only if empty or equals initial default
  const defaultCategory = initialDefaults.category || 'roads';
  if (!merged.category || merged.category === defaultCategory) {
    if (draft.category && draft.category !== CATEGORIES.OTHER.id) {
      merged.category = draft.category;
    }
  }

  // District: overwrite only if empty or equals initial default
  const defaultDistrict = initialDefaults.district || 'Salem';
  if (!merged.district || merged.district === defaultDistrict) {
    if (draft.district) {
      merged.district = draft.district;
      // If village is also present in draft and valid for new district, update village
      if (draft.village && isValidDistrictVillage(draft.district, draft.village)) {
        merged.village = draft.village;
      }
    }
  }

  // Village: overwrite only if empty or initial default
  if (!merged.village && draft.village) {
    merged.village = draft.village;
  }

  // Landmark: overwrite only if currently blank
  if (!merged.landmark || !merged.landmark.trim()) {
    if (draft.landmark) merged.landmark = draft.landmark;
  }

  // Problem Duration: overwrite only if currently blank
  if (!merged.problemDuration || !merged.problemDuration.trim()) {
    if (draft.problemDuration) merged.problemDuration = draft.problemDuration;
  }

  // Problem Type: overwrite only if currently blank
  if (!merged.problemType || !merged.problemType.trim()) {
    if (draft.problemType) merged.problemType = draft.problemType;
  }

  return merged;
}

/**
 * Loads problem-type options from the existing configured schema for that category.
 *
 * @param {string} categoryId - Category identifier (e.g., 'roads', 'water', 'streetlights')
 * @returns {string[]} List of problem-type strings configured in CATEGORY_DEFINITIONS
 */
export function getProblemTypesForCategory(categoryId) {
  if (!categoryId) return [];
  const catDef = Object.values(CATEGORY_DEFINITIONS).find((c) => c.id === categoryId);
  if (catDef && Array.isArray(catDef.problemTypes) && catDef.problemTypes.length > 0) {
    return catDef.problemTypes.map((pt) => pt.type);
  }
  return ['General Issue', 'Other Civic Problem'];
}

export const complaintFieldExtractionService = {
  extractComplaintFields,
  extractCategoryAndProblem,
  matchProblemTypeForCategory,
  getProblemTypesForCategory,
  normalizeLocationToken,
  extractDistrict,
  extractVillage,
  extractLandmark,
  extractProblemDuration,
  normalizeDuration,
  mergeDraftWithForm,
  CATEGORY_DEFINITIONS,
  DISTRICT_NAME_MAP,
  VILLAGE_ALIAS_MAP,
};

export default complaintFieldExtractionService;
