
const roles=['Customer','Staff','Owner']
const departments=['Technical support','Billing & credits','Account access','Server queue','Other']
const priorities=['Normal','Low','High','Urgent']
const states=['Waiting for staff','In progress','Waiting for customer','Closed']
const items={slot:['Server slot','One additional server',1],ram:['Memory','1 GB of shared RAM',1],disk:['Disk space','5 GB of shared disk space',5]}
const defaults={brand:'Sysactyl',signup:false,starting:0,daily:50,slot:500,ram:200,disk:100,freeSlots:1,freeRam:2,freeDisk:10,store:true,tickets:true,reopen:true,ticketLimit:5,queue:true,uptime:'24/7',panel:'',message:''}

export {roles, departments, priorities, states, items, defaults}
