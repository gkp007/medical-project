import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
const source = JSON.parse(readFileSync('../docs/reference-workbook-extract.json', 'utf8'));
const mappings = [
  {code:'LS_6228786',name:'Total Cholesterol',unit:'mg/dl',sheet:'Lipid Profile',source:'Total cholesterol'},
  {code:'LS_6228787',name:'Triglycerides',unit:'mg/dl',sheet:'Lipid Profile',source:'Triglycerides'},
  {code:'LS_6228789',name:'LDL Cholesterol',unit:'mg/dl',sheet:'Lipid Profile',source:'LDL cholesterol'},
  {code:'LS_6228857',name:'Non-HDL cholesterol',unit:'mg/dL',sheet:'Lipid Profile',source:'Non-HDL cholesterol'},
  {code:'LS_6228788',name:'HDL Cholesterol',unit:'mg/dl',sheet:'Lipid Profile',source:'HDL cholesterol (male)',gender:'Male'},
  {code:'LS_6228788',name:'HDL Cholesterol',unit:'mg/dl',sheet:'Lipid Profile',source:'HDL cholesterol (female)',gender:'Female'},
  {code:'LS_6228957',name:'Folic Acid',unit:'ng/mL',sheet:'Iron & Vitamins',source:'Folate'},
];
try {
 const plan:any[]=[];
 for(const m of mappings){
  const rows=source.rows.filter((x:any)=>x.sheet===m.sheet&&x.name===m.source);
  if(rows.length!==1) throw new Error(`Invalid source match: ${m.source}`);
  const row=rows[0], match=String(row.reference).match(/^\s*(<=|>=|<|>|≤|≥)\s*(\d+(?:\.\d+)?)\s*$/);
  if(!match)throw new Error(`Not a single decision limit: ${m.source}`);
  const test=await db.investigation.findUnique({where:{code:m.code},include:{parameters:{include:{ranges:true}}}});
  const params=test?.parameters.filter(p=>p.name===m.name&&p.unit.toLowerCase()===m.unit.toLowerCase())||[];
  if(params.length!==1)throw new Error(`Test or unit mismatch: ${m.code}`);
  const value=Number(match[2]), upper=match[1]==='<'||match[1]==='≤'||match[1]==='<=';
  plan.push({code:m.code,parameterId:params[0].id,parameter:m.name,unit:m.unit,existingRanges:params[0].ranges.length,gender:m.gender||'Any',minAge:18,maxAge:1000,lowerBound:upper?0:value,upperBound:upper?value:0,lowerOperator:upper?'none':match[1]==='>'?'gt':'gte',upperOperator:upper?(match[1]==='<'?'lt':'lte'):'none',displayRange:row.reference,sourceSheet:m.sheet,sourceRow:row.row,notes:row.notes});
 }
 console.log(JSON.stringify({status:'staged_only',reason:'One-sided ranges require the updated evaluator to be running before database import.',source:'Aastha_Blood_Test_Reference_Ranges.xlsx',plan},null,2));
} finally {await db.$disconnect()}
