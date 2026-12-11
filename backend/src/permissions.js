// One place that says who can do what. Admin configures users; Admin and Programmer have everything Manager has (D44).
export const ROLES=['owner','manager','accountant','admin','programmer','designer','store_manager','operator'];
export const ROLE_LABELS={owner:'Owner',manager:'Manager',accountant:'Accountant',admin:'Admin',programmer:'Programmer',designer:'Designer',store_manager:'Store manager',operator:'Operator'};
const MANAGERS=['manager','admin','programmer'];
const PERMS={
 'stock.view':ROLES,
 'history.view':['owner','manager','accountant','admin','programmer','store_manager','operator'],
 'stock.receive':[...MANAGERS,'store_manager'],
 'stock.opening':MANAGERS,
 'stock.issue':MANAGERS,
 'stock.settle':[...MANAGERS,'operator'],
 'catalog.edit':MANAGERS,
 'jobs.view':ROLES.filter(r=>r!=='accountant'),
 'jobs.edit':MANAGERS,
 'jobs.reopen':['admin','programmer'],
 'jobs.cut':[...MANAGERS,'operator'],
 'leftover.register':[...MANAGERS,'operator'],
 'leftover.scrap':MANAGERS,
 'audit.view':['owner','manager','admin'],
 'reports.view':['owner',...MANAGERS,'accountant'],
 'loans.view':['owner',...MANAGERS,'store_manager','accountant'],
 'reports.basic':['owner',...MANAGERS,'accountant'],
 'approvals.view':['owner',...MANAGERS,'store_manager'],
 'approvals.decide':MANAGERS,
 'loan.request':[...MANAGERS,'store_manager'],
 'count.submit':[...MANAGERS,'store_manager','operator'],
 'stock.void':[...MANAGERS,'store_manager'],
 'users.manage':['admin'],
 // Adding and removing racks, shelves and leftover sections: the admin only (Jaise, 5 Dec 2026).
 'racks.manage':['admin']
};
export const can=(role,perm)=>!!PERMS[perm]&&PERMS[perm].includes(role);
export const permsFor=role=>Object.keys(PERMS).filter(p=>can(role,p));
export const requirePerm=perm=>(req,res,next)=>can(req.user.role,perm)?next():res.status(403).json({error:'Not permitted'});
