"""Run from the project root after installing numpy, scipy, statsmodels and scikit-learn."""
import subprocess,json,math
import numpy as np
import statsmodels.api as sm
from scipy.stats import ttest_ind,chi2_contingency
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score,confusion_matrix,f1_score
from sklearn.neighbors import KNeighborsClassifier
from sklearn.linear_model import LinearRegression

code="""
import {dataset,demo} from './src/data.js'
import {analyze} from './src/engine.js'
const d=dataset(demo(),'demo')
let out={rows:d.rows}
for(let [id,y,x] of [['t',1,[6]],['chi',1,[7]],['ols',6,[3,4,5]],['reg',6,[3,4,5]],['class',7,[3,4,5]],['cluster',0,[3,4,5]]]){
 let r=analyze(d,{id,y,x,k:3,neighbors:5,ratio:.2})
 out[id]=[Object.values(r.metrics),r.table]
}
console.log(JSON.stringify(out))
"""
out=json.loads(subprocess.check_output(['node','--input-type=module','-e',code]))
rows=np.array(out['rows'])
x=rows[:,3:6].astype(float)
y=rows[:,6].astype(float)
group=rows[:,1]
target=rows[:,7]
g,h=[y[group==v] for v in dict.fromkeys(group)]
check=lambda a,b:np.testing.assert_allclose(a,b,rtol=1e-7,atol=1e-25)
t=ttest_ind(g,h,equal_var=False)
check(out['t'][0],[t.statistic,t.pvalue,g.mean()-h.mean(),t.df])
obs=np.array([[np.sum((group==a)&(target==b)) for b in dict.fromkeys(target)] for a in dict.fromkeys(group)])
chi=chi2_contingency(obs,correction=False)
check(out['chi'][0][:3],[chi.statistic,chi.pvalue,chi.dof])
m=sm.OLS(y,sm.add_constant(x)).fit()
check(np.array(out['ols'][1])[:,1:].astype(float),np.array([m.params,m.bse,m.pvalues]).T)
check(out['ols'][0],[m.rsquared,m.rsquared_adj,m.df_resid])
def split(groups):
 seed=42
 train,test=[],[]
 for ids in groups:
  for i in range(len(ids)-1,0,-1):
   seed=(1664525*seed+1013904223)%2**32
   j=int(seed/2**32*(i+1))
   ids[i],ids[j]=ids[j],ids[i]
  size=math.ceil(len(ids)*.2)
  test.extend(ids[:size])
  train.extend(ids[size:])
 return train,test
tr,te=split([list(range(len(y)))])
pred=LinearRegression().fit(x[tr],y[tr]).predict(x[te])
check(out['reg'][0],[np.abs(pred-y[te]).mean(),np.mean((pred-y[te])**2)**.5,len(tr),len(te)])
check([a[2] for a in out['reg'][1]],pred)
labels=list(dict.fromkeys(target))
tr,te=split([list(np.where(target==v)[0]) for v in labels])
sc=StandardScaler().fit(x[tr])
pred=KNeighborsClassifier(5,algorithm='brute').fit(sc.transform(x[tr]),target[tr]).predict(sc.transform(x[te]))
check(out['class'][0],[(target[te]==pred).mean(),f1_score(target[te],pred,average='macro'),len(tr),len(te)])
check([r[1:] for r in out['class'][1]],confusion_matrix(target[te],pred,labels=labels))
lab=np.array([r[1] for r in out['cluster'][1]])
z=(x-x.mean(0))/x.std(0,ddof=1)
centers=np.array([z[lab==l].mean(0) for l in sorted(set(lab))])
d2=((z[:,None,:]-centers)**2).sum(2)
assert np.all(d2.argmin(1)==np.unique(lab,return_inverse=True)[1])
check(out['cluster'][0],[3,silhouette_score(z,lab),d2.min(1).sum()])
for name in ['t','chi','ols','reg','class','cluster']:
 print(name,'PASS',out[name][0])
for name in ['t','chi','ols','class']: print(name, out[name][1])
