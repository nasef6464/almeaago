import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCheckpointLessonBody, checkpointPlayerQuestions } from './checkpointLessonBody.ts';

test('legacy plain text and missing, null or empty collections stay valid', () => {
  assert.deepEqual(decodeCheckpointLessonBody('شرح قديم'), { text:'شرح قديم', questions:[], error:false });
  for (const body of ['{"text":"شرح"}','{"text":"شرح","interactiveQuestions":null}','{"text":"شرح","interactiveQuestions":[]}']) {
    assert.deepEqual(decodeCheckpointLessonBody(body), { text:'شرح', questions:[], error:false });
  }
});

test('optional id-only definitions use Go zero defaults without fabricating an answer', () => {
  const decoded=decodeCheckpointLessonBody('{"interactiveQuestions":[{"id":"optional"}]}');
  assert.equal(decoded.error,false);
  assert.deepEqual(decoded.questions.map(q=>({id:q.id,timestamp:q.timestamp,mustPass:q.mustPass,rewatchTimestamp:q.rewatchTimestamp})),[{id:'optional',timestamp:0,mustPass:false,rewatchTimestamp:0}]);
  const [player]=checkpointPlayerQuestions(decoded);
  assert.equal(player.id,'optional');
  assert.equal(player.text,'');
  assert.deepEqual(player.options,[]);
  assert.equal('correctOptionIndex' in player,false);
});

test('required projected checkpoints preserve exact media, presentation, order and timing without exposing private fields',()=>{
  const first={id:'required-A',timestamp:30,rewatchTimestamp:12,actionOnFail:'rewatch',mustPass:true,sourceQuestionId:'source',sourceQuestionVersion:7,inlineQuestion:{text:'',options:['',''],pathCode:'GAT',imageAssetId:'media-stem',imageUrl:'/api/v1/media/assets/stem',imageAlt:'رسم',optionAssetIds:['a','b'],optionsEmbeddedInImage:true,passage:'قطعة',learnerPresentation:{optionLabelStyle:'latin',mathDirection:'ltr',numericStyle:'preserve',showOptionText:false,showOptionLabels:true,optionLabels:['A','B'],questionNumber:'0',showQuestionNumber:false,answer:'secret'},correctOptionIndex:1,explanation:'secret'}};
  const second={id:'required-B',timestamp:5,mustPass:true,inlineQuestion:{text:'Find x',options:['2','3']}};
  const body=JSON.stringify({text:'شرح',interactiveQuestions:[first,second]});
  const decoded=decodeCheckpointLessonBody(body);
  assert.equal(decoded.error,false);
  assert.deepEqual(decoded.questions.map(q=>q.id),['required-A','required-B']);
  assert.equal(decoded.questions[0].sourceQuestionVersion,7);
  const player=checkpointPlayerQuestions(decoded);
  assert.equal(player[0].pathCode,'GAT');
  assert.equal(player[0].imageAssetId,'media-stem');
  assert.equal(player[0].imageUrl,'/api/v1/media/assets/stem');
  assert.equal(player[0].imageAlt,'رسم');
  assert.deepEqual(player[0].optionAssetIds,['a','b']);
  assert.equal(player[0].passage,'قطعة');
  assert.equal(player[0].optionsEmbeddedInImage,true);
  assert.equal(player[0].timestamp,30);
  assert.equal(player[0].rewatchTimestamp,12);
  assert.equal(player[0].actionOnFail,'rewatch');
  assert.equal(player[0].mustPass,true);
  assert.deepEqual(player[0].learnerPresentation,{optionLabelStyle:'latin',mathDirection:'ltr',numericStyle:'preserve',showOptionText:false,showOptionLabels:true,optionLabels:['A','B'],questionNumber:'0',showQuestionNumber:false});
  assert.deepEqual(player[1].options,['2','3']);
  assert.equal(JSON.stringify(decoded).includes('correctOptionIndex'),false);
  assert.equal(JSON.stringify(player).includes('secret'),false);
  assert.equal(player[1].timestamp,5);
});

test('malformed known collections fail as a whole without silently dropping a required or malformed row',()=>{
  for (const body of ['{"interactiveQuestions":[', '{"interactiveQuestions":{}}', '{"interactiveQuestions":[null]}', '{"interactiveQuestions":[{"id":"x"},{"id":"x"}]}','{"interactiveQuestions":[{"id":" x"}]}','{"interactiveQuestions":[{"id":"x","timestamp":"2"}]}','{"interactiveQuestions":[{"id":"x","timestamp":1.5}]}','{"interactiveQuestions":[{"id":"x","mustPass":true}]}','{"interactiveQuestions":[{"id":"x","inlineQuestion":{"options":[1]}}]}','{"interactiveQuestions":[{"id":"x","inlineQuestion":{"learnerPresentation":{"showOptionText":"false"}}}]}',JSON.stringify({interactiveQuestions:Array.from({length:101},(_,i)=>({id:String(i)}))})]) {
    const decoded=decodeCheckpointLessonBody(body);
    assert.equal(decoded.error,true,body);
    assert.deepEqual(checkpointPlayerQuestions(decoded),[],body);
  }
});


test('Go nullable defaults, exact ID and recognized playback fields are not coerced',()=>{
  const body=decodeCheckpointLessonBody(JSON.stringify({interactiveQuestions:[
    {id:'\uFEFFexact',timestamp:null,rewatchTimestamp:-2,mustPass:null,actionOnFail:'legacy',inlineQuestion:{text:null,options:[null,''],optionAssetIds:[null,'image']}},
  ]}));
  assert.equal(body.error,false);
  assert.equal(body.questions[0].id,'\uFEFFexact');
  assert.equal(body.questions[0].timestamp,0);
  assert.equal(body.questions[0].rewatchTimestamp,-2);
  assert.equal(body.questions[0].actionOnFail,'legacy');
  assert.deepEqual(body.questions[0].inlineQuestion.options,['','']);
  assert.deepEqual(body.questions[0].inlineQuestion.optionAssetIds,['','image']);
  assert.equal(checkpointPlayerQuestions(body)[0].actionOnFail,undefined);
  assert.equal(decodeCheckpointLessonBody(JSON.stringify({interactiveQuestions:[{id:'\u0085space'}]})).error,true);
});
