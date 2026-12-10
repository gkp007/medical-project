import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';
import { applyBaseWorkbookPlan } from '../src/shared/clinical/baseWorkbookImport.js';
import { readFileSync } from 'node:fs';
const prisma = new PrismaClient();
type Entry = { code:string; parameter:string; unit:string; sheet:string; source:string; factor?:number; gender?:string };
const entries: Entry[] = [
 {code:'LS_6228773',parameter:'Fasting Blood Sugar',unit:'mg/dl',sheet:'Diabetes & Glucose',source:'Fasting plasma glucose'},
 {code:'LS_6228738',parameter:'Total Leukocyte Count',unit:'cumm',sheet:'CBC & Haematology',source:'WBC count',factor:1000},
 {code:'LS_6228763',parameter:'WBC Count',unit:'/cumm',sheet:'CBC & Haematology',source:'WBC count',factor:1000},
 ...['LS_6228746','LS_6228866'].map(code=>({code,parameter:'Platelet Count',unit:'lakhs/cumm',sheet:'CBC & Haematology',source:'Platelet count',factor:0.01})),
 ...[['Neutrophils','Neutrophils'],['Lymphocyte','Lymphocytes'],['Monocytes','Monocytes'],['Eosinophils','Eosinophils'],['Basophils','Basophils']].map(([parameter,source])=>({code:'LS_6228739',parameter,source,unit:'%',sheet:'CBC & Haematology'})),
 ...[['Absolute Neutrophil Count (ANC)','Absolute neutrophil count (ANC)'],['Absolute Lymphocyte Count (ALC)','Absolute lymphocyte count'],['Absolute Eosinophil Count','Absolute eosinophil count']].map(([parameter,source])=>({code:'LS_6228740',parameter,source,unit:'/cumm',factor:1000,sheet:'CBC & Haematology'})),
 {code:'LS_6228747',parameter:'Absolute Eosinophil Count',unit:'/cumm',factor:1000,sheet:'CBC & Haematology',source:'Absolute eosinophil count'},
 ...['male','female'].map(g=>({code:'LS_6228839',parameter:'RBC',unit:'million/cumm',sheet:'CBC & Haematology',source:`RBC count (${g})`,gender:g==='male'?'Male':'Female'})),
 ...['male','female'].flatMap(g=>[['LS_6228839','HCT/PCV'],['LS_6228930','Packed Cell Volume (PCV)']].map(([code,parameter])=>({code,parameter,unit:'%',sheet:'CBC & Haematology',source:`Haematocrit / PCV (${g})`,gender:g==='male'?'Male':'Female'}))),
 {code:'LS_6228759',parameter:'Reticulocyte Count',unit:'%',sheet:'CBC & Haematology',source:'Reticulocyte count'},
 {code:'LS_6228757',parameter:'Mean Corpuscular Volume, MCV',unit:'fl',sheet:'CBC & Haematology',source:'MCV'},
 ...[['LS_6228839','MCV','fL','MCV'],['LS_6228839','MCH','Pg','MCH'],['LS_6228839','RDW-CV','%','RDW-CV'],['LS_6228930','MCV','fL','MCV'],['LS_6228930','MCH','Pg','MCH']].map(([code,parameter,unit,source])=>({code,parameter,unit,source,sheet:'CBC & Haematology'})),
 ...[['LS_6228776','Serum Bilirubin (Total)','mg/dl','Total bilirubin'],['LS_6228777','Serum Bilirubin (Direct)','mg/dl','Direct bilirubin'],['LS_6228782','SGOT (AST)','U/L','AST / SGOT'],['LS_6228781','SGPT (ALT)','U/L','ALT / SGPT'],['LS_6228785','Serum Alkaline Phosphatase','U/L','Alkaline phosphatase (ALP)'],['LS_6228783','Serum Protein','g/dl','Total protein'],['LS_6228784','Serum Albumin','g/dl','Albumin']].map(([code,parameter,unit,source])=>({code,parameter,unit,source,sheet:'Liver Function'})),
 ...[['LS_6228772','Serum Urea','mg/dl','Urea'],['LS_6228795','Serum Sodium','mmol/L','Sodium'],['LS_6228799','Serum Potassium','mmol/L','Potassium'],['LS_6228806','Serum Chloride','mmol/L','Chloride'],['LS_6228802','Serum Calcium','mg/dl','Calcium, total'],['LS_6228803','Total Calcium','mg/dL','Calcium, total'],['LS_6228770','Serum Phosphorus','mg/dL','Phosphorus'],['LS_6228865','Magnesium','mg/dL','Magnesium']].map(([code,parameter,unit,source])=>({code,parameter,unit,source,sheet:'Kidney & Electrolytes'})),
 ...['male','female'].map(g=>({code:'LS_6228771',parameter:'Serum Creatinine',unit:'mg/dl',sheet:'Kidney & Electrolytes',source:`Creatinine (${g})`,gender:g==='male'?'Male':'Female'})),
 ...['male','female'].map(g=>({code:'LS_6228779',parameter:'Serum Uric Acid',unit:'mg/dl',sheet:'Kidney & Electrolytes',source:`Uric acid (${g})`,gender:g==='male'?'Male':'Female'})),
 {code:'LS_6228817',parameter:'Vitamin B12',unit:'pg/mL',sheet:'Iron & Vitamins',source:'Vitamin B12'},
];
const input = JSON.parse(readFileSync('../docs/reference-workbook-extract.json','utf8'));
const apply=process.argv.includes('--apply');
try {
 const plan: any[]=[];
 let appliedResult: { applied: number; skipped: number } | undefined;
 for(const m of entries){
  const rows=input.rows.filter((r:any)=>r.sheet===m.sheet&&r.name===m.source);
  if(rows.length!==1)throw Error(`Source mismatch: ${m.sheet} ${m.source}`);
  const r=rows[0]; const match=String(r.reference).match(/^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*$/);
  if(!match)throw Error(`Non-interval: ${m.source} ${r.reference}`);
  const test=await prisma.investigation.findUnique({where:{code:m.code},include:{parameters:{include:{ranges:true}}}});
  const parameters=test?.parameters.filter(p=>p.name===m.parameter&&p.unit===m.unit) || [];
  if(parameters.length!==1)throw Error(`Parameter or unit mismatch: ${m.code} ${m.parameter} ${m.unit}`);
  const p=parameters[0]; let item=plan.find(x=>x.parameterId===p.id);
  if(!item){item={parameterId:p.id,testCode:m.code,parameter:p.name,unit:p.unit,existing:p.ranges.length,intervals:[]};plan.push(item)}
  const factor=m.factor||1; const lower=Number((Number(match[1])*factor).toPrecision(12)), upper=Number((Number(match[2])*factor).toPrecision(12));
  item.intervals.push({gender:m.gender||'Any',minAge:18,maxAge:1000,lowerBound:lower,upperBound:upper,textualNormal:JSON.stringify({displayRange:`${lower} - ${upper}`,minAgeUnit:'Years',maxAgeUnit:'Years',selectType:'numeric_range',sourceWorkbook:'Aastha_Blood_Test_Reference_Ranges.xlsx',sourceSheet:m.sheet,sourceRow:r.row,sourceNote:r.notes||null})});
 }
 if(apply){
  const schema = new URL(process.env.DATABASE_URL || '').searchParams.get('schema') || 'public';
  if (!(process.env.NODE_ENV === 'test' && /^codex_e2e_[a-f0-9]{24}$/.test(schema))) await verifyReferenceDeployment(process.env.DATABASE_URL || '', process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
  appliedResult = await applyBaseWorkbookPlan(prisma, plan);
 }
 console.log(JSON.stringify({mode:apply?'applied':'preview',parameters:plan.length,eligibleAtPreview:plan.filter(x=>!x.existing).length,skippedExistingAtPreview:plan.filter(x=>x.existing).length,intervalsAtPreview:plan.filter(x=>!x.existing).reduce((n,x)=>n+x.intervals.length,0),...(appliedResult ? { applied: appliedResult.applied, skipped: appliedResult.skipped } : {}),plan},null,2));
}finally{await prisma.$disconnect()}
