import { PrismaClient } from '@prisma/client';
const db=new PrismaClient();
try {
 const test=await db.investigation.findUnique({where:{code:'LS_6228744'},include:{parameters:{include:{ranges:true}}}});
 const matches=test?.parameters.filter(p=>p.name==='Mean Platelet Volume, MPV'&&p.unit.toLowerCase()==='fl')||[];
 if(matches.length!==1)throw Error('Test/parameter/unit do not match the observed Labsmart record');
 const p=matches[0];
 if(p.ranges.length) { console.log('Existing ranges preserved; no change made.'); }
 else {
  const result=await db.$transaction(async tx=>{if(await tx.parameterRange.count({where:{parameterId:p.id}}))throw Error('Range appeared during import');return tx.parameterRange.create({data:{parameterId:p.id,gender:'Any',minAge:0,maxAge:120,lowerBound:6.5,upperBound:12,textualNormal:JSON.stringify({displayRange:'6.5 - 12',minAgeUnit:'Years',maxAgeUnit:'Years',selectType:'numeric_range',source:'Labsmart test account',sourceUrl:'https://app.labsmartlis.com/37749971/lab_tests/6228744',sourceField:'9446454',sourceObserved:'2026-12-10'})}})});
  console.log(JSON.stringify({parameter:p.name,unit:p.unit,rangeId:result.id,lower:result.lowerBound,upper:result.upperBound}));
 }
}finally{await db.$disconnect()}
