
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { cors } from 'hono/cors'
import graph from './graph.ts'
import {Command,GraphInterrupt} from "@langchain/langgraph"
import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";

const app = new Hono()
app.use('*', cors()) 

type a=""
app.post('/:thread_id', async (c) => {
  
  const {thread_id} = c.req.param()
  const data = await c.req.json()
  
  return streamSSE(c, async (stream) => {
    const events = await graph.stream({messages:[data]},{
      configurable: {
      thread_id
    },
    streamMode: ["messages","updates"]
    })
    type a=typeof events

    await awaitAllCallbacks();

    return streamEvents(events,stream)
  })
})

app.post('/:thread_id/approve', async (c) => {
  const {thread_id} = c.req.param()
  const data = await c.req.json()
  if(!data.id){
    return c.json({message:"未知的审批事件",status:0})
  }

  return streamSSE(c, async (stream) => {
    const events = await graph.stream(new Command({resume:{id:data.id,decision:data.decision}}),{
      configurable: {
      thread_id
    },
     streamMode: ["messages","updates"]
    })
    await awaitAllCallbacks();
    return streamEvents(events,stream)
  }
)
})


async function streamEvents(events:any,stream:any){
   for await(const chunk of events ){
    const [mode, payload] = chunk
  
    // const [msg] =  event as [{contentBlocks?: Array<{ type: string; text?: string }> }]
      
    // const [type,[msg]] = chunk as [ string,[{ contentBlocks?: Array<{ type: string; text?: string }> }]];
    // const text = msg.contentBlocks
        // ?.filter((b) => b.type == "text")
        // .map((b) => b.text ?? "")
        // .join("") ?? "";
          if(mode=='updates'&&chunk[1].__interrupt__){
            const interruptData=chunk[1].__interrupt__[0]
            await stream.writeSSE({ event: "interrupt", data:JSON.stringify({data:interruptData}) });
          }
          if(mode=='messages'){
            const [msg, meta] = payload as [ any , { langgraph_node ?: string }]
            if(msg.type != "ai"){
              continue
            }
            const text = (msg.contentBlocks as Array<{ type: string; text?: string }>)
            ?.filter((b) => b.type == "text")
            .map((b) => b.text ?? "")
            .join("") ?? "";
            console.log(chunk)
            console.log(text)
            if(text){
                await stream.writeSSE({ event: "message", data:  text });
              }
            }
    // if (text) await stream.writeSSE({ event: "token", data: text });

  }

  
}


serve({
  fetch: app.fetch,
  port: 3000
}, (info) => {
  console.log(`Server is running on http://localhost:${info.port}`)
})
