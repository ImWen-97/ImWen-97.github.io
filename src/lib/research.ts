import paperData from '@/data/research/papers.json'
import peopleData from '@/data/research/people.json'
import projectData from '@/data/research/projects.json'
import recordData from '@/data/research/records.json'
import stageData from '@/data/research/stages.json'

export type Paper = { id: string; title: string; titleZh?: string; authors: string[]; venue: string; year: number | null; doi: string; abstract: string; paperUrl: string; codeUrl: string }
export type Person = { id: string; name: string; description?: string }
export type ResearchProject = { id: string; title: string; kind: 'conference' | 'journal' | 'topic'; description?: string; deadline?: string; archived?: boolean; memberIds: string[]; paperSessions?: Record<string,string> }
export type ResearchRecord = { id: string; paperId: string; scope: 'daily' | 'project'; projectId?: string; personId?: string; status: 'todo' | 'reading' | 'done'; tags: string[]; updatedAt?: string }
export type StageSummary = { id: string; projectId: string; personId: string; updatedAt?: string }
export const papers = paperData as Paper[]
export const people = peopleData as Person[]
export const projects = projectData as ResearchProject[]
export const records = recordData as ResearchRecord[]
export const stages = stageData as StageSummary[]
export const paperById = new Map(papers.map(x => [x.id, x]))
export const personById = new Map(people.map(x => [x.id, x]))
export const projectById = new Map(projects.map(x => [x.id, x]))
export const progress = (items: ResearchRecord[]) => ({ done: items.filter(r => r.status === 'done').length, total: items.length, percent: items.length ? Math.round(items.filter(r => r.status === 'done').length * 100 / items.length) : 0 })
export const statusLabel = (s: string) => ({ todo: '待调研', reading: '调研中', done: '已完成' } as Record<string, string>)[s] || s
